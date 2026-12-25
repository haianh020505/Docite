"""Abstract tenant-scoped vector-store contract."""

from abc import ABC, abstractmethod

from docite_ai.types import PageChunk, RetrievedChunk


class VectorStore(ABC):
    @abstractmethod
    async def upsert(
        self,
        chunks: list[PageChunk],
        embeddings: list[list[float]],
        tenant_id: str,
    ) -> None:
        """Store embeddings tagged with the required tenant_id."""

    @abstractmethod
    async def search(
        self,
        query_embedding: list[float],
        tenant_id: str,
        top_k: int,
        document_ids: list[str],
    ) -> list[RetrievedChunk]:
        """Return only chunks of tenant_id whose document_id is in document_ids."""

    @abstractmethod
    async def sparse_search(
        self,
        query: str,
        tenant_id: str,
        top_k: int,
        document_ids: list[str],
    ) -> list[RetrievedChunk]:
        """Like search, but ranked by exact words (BM25) instead of vectors."""

    @abstractmethod
    async def list_document_ids(self, tenant_id: str) -> set[str]:
        """Return the document IDs that have vectors inside tenant_id."""

    @abstractmethod
    async def delete_document(self, document_id: str, tenant_id: str) -> None:
        """Delete a document only inside tenant_id."""
