"""Smoke tests for tenant-scoped vector-store behavior."""

import asyncio
from collections import Counter
from typing import Any

import chromadb
import pytest

from docite_ai.types import PageChunk
from docite_ai.vectorstore.chromadb import ChromaVectorStore


class FakeCollection:
    def __init__(self) -> None:
        self.upsert_call: dict[str, Any] | None = None
        self.query_call: dict[str, Any] | None = None
        self.delete_call: dict[str, Any] | None = None
        self.get_call: dict[str, Any] | None = None

    def upsert(self, **kwargs: Any) -> None:
        self.upsert_call = kwargs

    def query(self, **kwargs: Any) -> dict[str, list[list[Any]]]:
        self.query_call = kwargs
        return {
            "documents": [["Nội dung"]],
            "metadatas": [[
                {
                    "tenant_id": "tenant-a",
                    "document_id": "document-1",
                    "filename": "guide.pdf",
                    "page_number": 2,
                    "chunk_index": 0,
                }
            ]],
            "distances": [[0.1]],
        }

    def delete(self, **kwargs: Any) -> None:
        self.delete_call = kwargs

    def get(self, **kwargs: Any) -> dict[str, list[dict[str, str]]]:
        self.get_call = kwargs
        return {
            "metadatas": [
                {"document_id": "d1"},
                {"document_id": "d1"},
                {"document_id": "d2"},
            ]
        }


def store_on(collection: Any) -> ChromaVectorStore:
    store = object.__new__(ChromaVectorStore)
    store.collection = collection
    store._indexes = {}
    store._writes = Counter()
    store._build_lock = asyncio.Lock()
    return store


def make_store() -> tuple[ChromaVectorStore, FakeCollection]:
    collection = FakeCollection()
    return store_on(collection), collection


class WatchedCollection:
    """A real in-memory collection that records which tenants were read with get."""

    def __init__(self, name: str) -> None:
        # The client shares its data inside one process, so each test needs its own name.
        self.real = chromadb.EphemeralClient().get_or_create_collection(
            name, metadata={"hnsw:space": "cosine"}
        )
        self.read_tenants: list[str] = []
        self.after_first_get: Any = None

    def __getattr__(self, name: str) -> Any:
        return getattr(self.real, name)

    def get(self, **kwargs: Any) -> Any:
        result = self.real.get(**kwargs)
        self.read_tenants.append(kwargs["where"]["tenant_id"])
        if self.after_first_get:
            action, self.after_first_get = self.after_first_get, None
            action()
        return result


async def add(store: ChromaVectorStore, tenant_id: str, document_id: str, *texts: str) -> None:
    chunks = [PageChunk(t, document_id, f"{document_id}.pdf", 1, i) for i, t in enumerate(texts)]
    await store.upsert(chunks, [[1.0, 0.0]] * len(chunks), tenant_id)


# BM25 scores a word found in half the chunks as zero, so every tenant gets several chunks.
FILLER = ("hồ sơ đăng ký", "thời hạn nộp", "phí thẩm định")


def test_configured_path_is_used(monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> None:
    monkeypatch.setenv("CHROMA_DIR", str(tmp_path / "vectors"))
    monkeypatch.setenv("GROQ_MODEL", "test-model")

    from docite_ai.config import AIConfig

    config = AIConfig()
    assert config.chroma_dir == tmp_path / "vectors"
    assert config.generation_model == "test-model"


@pytest.mark.asyncio
async def test_upsert_tags_every_vector_with_tenant() -> None:
    store, collection = make_store()
    chunk = PageChunk("Nội dung", "document-1", "guide.pdf", 2, 0)

    await store.upsert([chunk], [[0.1, 0.2]], "tenant-a")

    assert collection.upsert_call is not None
    assert collection.upsert_call["metadatas"] == [
        {
            "tenant_id": "tenant-a",
            "document_id": "document-1",
            "filename": "guide.pdf",
            "page_number": 2,
            "chunk_index": 0,
            "page_end": 2,
            "section_path": "",
        }
    ]
    assert collection.upsert_call["ids"] == ["tenant-a:document-1:0"]


@pytest.mark.asyncio
async def test_upsert_writes_page_end_and_section_path() -> None:
    store, collection = make_store()
    chunk = PageChunk("Nội dung", "document-1", "guide.pdf", 2, 0, 3, "Chương I › Điều 1.")

    await store.upsert([chunk], [[0.1, 0.2]], "tenant-a")

    assert collection.upsert_call is not None
    [metadata] = collection.upsert_call["metadatas"]
    assert (metadata["page_end"], metadata["section_path"]) == (3, "Chương I › Điều 1.")


@pytest.mark.asyncio
async def test_search_defaults_metadata_of_chunker_1_vectors() -> None:
    # A real in-memory collection: chunker 1 vectors stay in Chroma until re-ingested.
    store = store_on(
        chromadb.EphemeralClient().get_or_create_collection(
            "chunker-1-vectors", metadata={"hnsw:space": "cosine"}
        )
    )
    store.collection.upsert(
        ids=["tenant-a:old:0"],
        embeddings=[[1.0, 0.0]],
        documents=["Cũ"],
        metadatas=[
            {
                "tenant_id": "tenant-a",
                "document_id": "old",
                "filename": "old.pdf",
                "page_number": 4,
                "chunk_index": 0,
            }
        ],
    )
    await store.upsert([PageChunk("Mới", "new", "new.pdf", 2, 0, 3)], [[1.0, 0.0]], "tenant-a")

    results = await store.search([1.0, 0.0], "tenant-a", 5, ["old", "new"])

    chunks = sorted((r.chunk for r in results), key=lambda c: c.document_id)
    assert [(c.document_id, c.page_number, c.page_end, c.section_path) for c in chunks] == [
        ("new", 2, 3, ""),
        ("old", 4, 4, ""),
    ]


@pytest.mark.asyncio
async def test_search_always_passes_tenant_filter() -> None:
    store, collection = make_store()

    results = await store.search([0.1, 0.2], "tenant-a", 5, ["document-1", "document-2"])

    assert collection.query_call is not None
    assert collection.query_call["where"] == {
        "$and": [
            {"tenant_id": "tenant-a"},
            {"document_id": {"$in": ["document-1", "document-2"]}},
        ]
    }
    assert results[0].chunk.document_id == "document-1"
    assert results[0].chunk.page_number == 2


@pytest.mark.asyncio
async def test_search_with_no_documents_skips_query() -> None:
    store, collection = make_store()

    assert await store.search([0.1], "tenant-a", 5, []) == []
    assert collection.query_call is None


@pytest.mark.asyncio
async def test_list_document_ids_is_tenant_scoped() -> None:
    store, collection = make_store()

    assert await store.list_document_ids("tenant-a") == {"d1", "d2"}
    assert collection.get_call is not None
    assert collection.get_call["where"] == {"tenant_id": "tenant-a"}
    assert collection.get_call["include"] == ["metadatas"]


@pytest.mark.asyncio
async def test_delete_scopes_document_to_tenant() -> None:
    store, collection = make_store()

    await store.delete_document("document-1", "tenant-a")

    assert collection.delete_call == {
        "where": {"$and": [{"tenant_id": "tenant-a"}, {"document_id": "document-1"}]}
    }


@pytest.mark.asyncio
async def test_vector_operations_require_tenant() -> None:
    store, _ = make_store()
    chunk = PageChunk("Nội dung", "document-1", "guide.pdf", 2, 0)

    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.upsert([chunk], [[0.1]], "")
    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.search([0.1], "", 5, ["d1"])
    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.sparse_search("phạt", "", 5, ["d1"])
    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.list_document_ids("")
    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.delete_document("document-1", "")


@pytest.mark.asyncio
async def test_sparse_search_with_no_documents_skips_reading() -> None:
    store, collection = make_store()

    assert await store.sparse_search("phạt", "tenant-a", 5, []) == []
    assert collection.get_call is None


@pytest.mark.asyncio
async def test_sparse_search_never_returns_another_tenant() -> None:
    store = store_on(WatchedCollection("sparse-tenants"))
    await add(store, "tenant-a", "a1", *FILLER)
    await add(store, "tenant-b", "b1", "mật khẩu két sắt", *FILLER)

    ids = ["a1", "b1"]
    ours = await store.sparse_search("mật khẩu két sắt", "tenant-a", 30, ids)
    theirs = await store.sparse_search("mật khẩu két sắt", "tenant-b", 30, ids)

    assert [h.chunk.document_id for h in ours if h.chunk.document_id == "b1"] == []
    assert theirs[0].chunk.text == "mật khẩu két sắt"


@pytest.mark.asyncio
async def test_sparse_search_sees_new_and_deleted_documents() -> None:
    store = store_on(WatchedCollection("sparse-new-deleted"))
    await add(store, "tenant-a", "d1", *FILLER)
    ids = ["d1", "d2"]
    assert await store.sparse_search("buôn lậu", "tenant-a", 30, ids) == []

    await add(store, "tenant-a", "d2", "phạt buôn lậu")
    [found] = await store.sparse_search("buôn lậu", "tenant-a", 30, ids)
    assert found.chunk.document_id == "d2"

    await store.delete_document("d2", "tenant-a")
    assert await store.sparse_search("buôn lậu", "tenant-a", 30, ids) == []


@pytest.mark.asyncio
async def test_sparse_search_sees_reingested_text() -> None:
    store = store_on(WatchedCollection("sparse-reingest"))
    await add(store, "tenant-a", "d1", "phạt buôn lậu", *FILLER)
    assert await store.sparse_search("buôn lậu", "tenant-a", 30, ["d1"])

    await store.delete_document("d1", "tenant-a")
    await add(store, "tenant-a", "d1", "trốn thuế", *FILLER)

    assert await store.sparse_search("buôn lậu", "tenant-a", 30, ["d1"]) == []
    [found] = await store.sparse_search("trốn thuế", "tenant-a", 30, ["d1"])
    assert found.chunk.text == "trốn thuế"


@pytest.mark.asyncio
async def test_write_during_build_is_not_lost() -> None:
    collection = WatchedCollection("sparse-write-during-build")
    store = store_on(collection)
    await add(store, "tenant-a", "d1", *FILLER)
    # The build runs in a thread, so another request can write between its read and its end.
    collection.after_first_get = lambda: asyncio.run(add(store, "tenant-a", "d2", "phạt buôn lậu"))

    await store.sparse_search("buôn lậu", "tenant-a", 30, ["d1", "d2"])
    [found] = await store.sparse_search("buôn lậu", "tenant-a", 30, ["d1", "d2"])

    assert found.chunk.document_id == "d2"


@pytest.mark.asyncio
async def test_sparse_index_is_reused() -> None:
    collection = WatchedCollection("sparse-reuse")
    store = store_on(collection)
    await add(store, "tenant-a", "d1", *FILLER)

    await store.sparse_search("hồ sơ", "tenant-a", 30, ["d1"])
    await store.sparse_search("thời hạn", "tenant-a", 30, ["d1"])

    assert collection.read_tenants == ["tenant-a"]


@pytest.mark.asyncio
async def test_simultaneous_first_questions_share_one_build() -> None:
    collection = WatchedCollection("sparse-simultaneous")
    store = store_on(collection)
    await add(store, "tenant-a", "d1", *FILLER)

    results = await asyncio.gather(
        *(store.sparse_search("hồ sơ", "tenant-a", 30, ["d1"]) for _ in range(3))
    )

    assert [len(hits) for hits in results] == [1, 1, 1]
    assert collection.read_tenants == ["tenant-a"]


@pytest.mark.asyncio
async def test_keeps_eight_indexes() -> None:
    collection = WatchedCollection("sparse-eviction")
    store = store_on(collection)
    tenants = [f"tenant-{n}" for n in range(9)]
    for tenant_id in [*tenants, tenants[-1], tenants[0]]:
        await store.sparse_search("hồ sơ", tenant_id, 30, ["d1"])

    assert collection.read_tenants == [*tenants, tenants[0]]
