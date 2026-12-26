"""docite_ai/vectorstore/chromadb.py — ChromaDB vector store.

One persistent collection is shared by all tenants. Isolation is enforced at
query time by requiring tenant_id and passing it as a metadata filter.
"""

import asyncio
from collections import Counter
from pathlib import Path
from typing import Any

import chromadb

from docite_ai.retrieval.hybrid import SparseIndex
from docite_ai.types import PageChunk, RetrievedChunk

# One BM25 index takes about 50 MB for 3,700 chunks, 85 MB once it also serves questions
# without accents.
MAX_SPARSE_INDEXES = 8


def _page_chunk(text: str, metadata: dict[str, Any]) -> PageChunk:
    return PageChunk(
        text=text,
        document_id=str(metadata["document_id"]),
        filename=str(metadata["filename"]),
        page_number=int(metadata["page_number"]),
        chunk_index=int(metadata["chunk_index"]),
        # Vectors written by chunker 1 lack both keys until re-ingested.
        page_end=int(metadata.get("page_end", metadata["page_number"])),
        section_path=str(metadata.get("section_path", "")),
    )


class ChromaVectorStore:
    def __init__(
        self,
        path: str = "./storage/chroma",
        collection_name: str = "docite_chunks",
    ) -> None:
        Path(path).mkdir(parents=True, exist_ok=True)
        client = chromadb.PersistentClient(path=path)
        self.collection = client.get_or_create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine"},
        )
        self._indexes: dict[str, SparseIndex] = {}
        self._writes = Counter[str]()
        self._build_lock = asyncio.Lock()

    async def upsert(
        self,
        chunks: list[PageChunk],
        embeddings: list[list[float]],
        tenant_id: str,
    ) -> None:
        if not tenant_id:
            raise ValueError("tenant_id is required")
        self.collection.upsert(
            ids=[f"{tenant_id}:{chunk.document_id}:{chunk.chunk_index}" for chunk in chunks],
            embeddings=embeddings,
            documents=[chunk.text for chunk in chunks],
            metadatas=[
                {
                    "tenant_id": tenant_id,
                    "document_id": chunk.document_id,
                    "filename": chunk.filename,
                    "page_number": chunk.page_number,
                    "chunk_index": chunk.chunk_index,
                    "page_end": chunk.page_end,
                    "section_path": chunk.section_path,
                }
                for chunk in chunks
            ],
        )
        self._drop_index(tenant_id)

    async def search(
        self,
        query_embedding: list[float],
        tenant_id: str,
        top_k: int,
        document_ids: list[str],
    ) -> list[RetrievedChunk]:
        if not tenant_id:
            raise ValueError("tenant_id is required")
        if not document_ids:
            return []
        result: dict[str, Any] = self.collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            where={
                "$and": [
                    {"tenant_id": tenant_id},
                    {"document_id": {"$in": document_ids}},
                ]
            },
            include=["documents", "metadatas", "distances"],
        )
        documents = result.get("documents", [[]])[0]
        metadatas = result.get("metadatas", [[]])[0]
        distances = result.get("distances", [[]])[0]
        return [
            RetrievedChunk(
                chunk=_page_chunk(text, metadata),
                score=1.0 - float(distance),
            )
            for text, metadata, distance in zip(
                documents,
                metadatas,
                distances,
                strict=False,
            )
        ]

    async def sparse_search(
        self,
        query: str,
        tenant_id: str,
        top_k: int,
        document_ids: list[str],
    ) -> list[RetrievedChunk]:
        if not tenant_id:
            raise ValueError("tenant_id is required")
        if not document_ids:
            return []
        index = await self._get_index(tenant_id)
        return await asyncio.to_thread(index.search, query, top_k, document_ids)

    async def _get_index(self, tenant_id: str) -> SparseIndex:
        if tenant_id not in self._indexes:
            # One build at a time: questions asked together share it, and memory stays bounded.
            async with self._build_lock:
                if tenant_id not in self._indexes:
                    writes = self._writes[tenant_id]
                    # Reading and indexing thousands of chunks takes about a second; keep the
                    # event loop free.
                    index = await asyncio.to_thread(self._build_index, tenant_id)
                    if self._writes[tenant_id] != writes:
                        return index  # a write made it stale: use it once, do not keep it
                    self._indexes[tenant_id] = index
                    if len(self._indexes) > MAX_SPARSE_INDEXES:
                        del self._indexes[next(iter(self._indexes))]
        self._indexes[tenant_id] = self._indexes.pop(tenant_id)  # last = most recently used
        return self._indexes[tenant_id]

    def _build_index(self, tenant_id: str) -> SparseIndex:
        result: dict[str, Any] = self.collection.get(
            where={"tenant_id": tenant_id}, include=["documents", "metadatas"]
        )
        return SparseIndex(
            [
                _page_chunk(text, metadata)
                for text, metadata in zip(result["documents"], result["metadatas"], strict=True)
            ]
        )

    def _drop_index(self, tenant_id: str) -> None:
        """Forget the tenant's BM25 index; call it after every write."""
        self._writes[tenant_id] += 1
        self._indexes.pop(tenant_id, None)

    async def list_document_ids(self, tenant_id: str) -> set[str]:
        if not tenant_id:
            raise ValueError("tenant_id is required")
        # shortcut: loads all of one tenant's vector metadata at once;
        # page with limit/offset when a tenant exceeds ~100k chunks.
        result: dict[str, Any] = self.collection.get(
            where={"tenant_id": tenant_id}, include=["metadatas"]
        )
        return {str(metadata["document_id"]) for metadata in result.get("metadatas") or []}

    async def delete_document(self, document_id: str, tenant_id: str) -> None:
        if not tenant_id:
            raise ValueError("tenant_id is required")
        self.collection.delete(
            where={"$and": [{"tenant_id": tenant_id}, {"document_id": document_id}]}
        )
        self._drop_index(tenant_id)
