"""Smoke tests for tenant-scoped vector-store behavior."""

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


def make_store() -> tuple[ChromaVectorStore, FakeCollection]:
    collection = FakeCollection()
    store = object.__new__(ChromaVectorStore)
    store.collection = collection
    return store, collection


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
    store = object.__new__(ChromaVectorStore)
    store.collection = chromadb.EphemeralClient().get_or_create_collection(
        "chunker-1-vectors", metadata={"hnsw:space": "cosine"}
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
        await store.list_document_ids("")
    with pytest.raises(ValueError, match="tenant_id is required"):
        await store.delete_document("document-1", "")
