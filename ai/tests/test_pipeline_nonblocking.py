"""Ingestion and reranking must not block the event loop that also serves API requests."""

import asyncio
import time

import numpy as np
import pytest

from docite_ai import pipeline
from docite_ai.types import PageChunk, RetrievedChunk


@pytest.mark.asyncio
async def test_ingest_keeps_event_loop_responsive(monkeypatch):
    def slow_extract(_bytes, document_id, filename, doc_type):
        time.sleep(0.5)  # stands in for CPU-bound PDF parsing
        return [PageChunk("text", document_id, filename, 1, 0)], 1, "general", "a"

    class FakeEmbedder:
        def embed(self, texts, batch_size=256):
            time.sleep(0.5)  # stands in for CPU-bound embedding
            return [np.zeros(3) for _ in texts]

    class FakeStore:
        async def upsert(self, *_args):
            return None

    monkeypatch.setattr(pipeline, "_extract_chunks", slow_extract)
    monkeypatch.setattr(pipeline, "_embedder", FakeEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", FakeStore())

    ticks = 0

    async def ticker():
        nonlocal ticks
        while True:
            ticks += 1
            await asyncio.sleep(0.05)

    task = asyncio.create_task(ticker())
    chunks, page_count, applied = await pipeline.ingest_document("doc", "tenant", "a.pdf", b"%PDF")
    task.cancel()

    assert (len(chunks), page_count, applied) == (1, 1, "general")
    # A blocked loop would tick about once; a free loop ticks roughly every 50 ms for 1 s.
    assert ticks >= 10


@pytest.mark.asyncio
async def test_retrieve_keeps_event_loop_responsive(monkeypatch):
    found = [RetrievedChunk(PageChunk("text", "doc", "a.pdf", 1, 0), 0.9)]

    class FakeEmbedder:
        def embed(self, _texts):
            return iter([np.zeros(3)])

    class FakeStore:
        async def search(self, *_args):
            return found

        async def sparse_search(self, *_args):
            return []

    def slow_rerank(_question, hits):
        time.sleep(0.5)  # stands in for the cross-encoder
        return hits

    monkeypatch.setattr(pipeline, "_embedder", FakeEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", FakeStore())
    monkeypatch.setattr(pipeline, "rerank", slow_rerank)

    ticks = 0

    async def ticker():
        nonlocal ticks
        while True:
            ticks += 1
            await asyncio.sleep(0.05)

    task = asyncio.create_task(ticker())
    assert len(await pipeline.retrieve("q", "tenant", ["doc"])) == 1
    task.cancel()

    # A blocked loop would tick about once; a free loop ticks roughly every 50 ms for 0.5 s.
    assert ticks >= 5
