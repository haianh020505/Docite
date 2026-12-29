"""Time Chroma writes and tenant-filtered reads on this machine; no model, no network.

Usage (from evals/): python tools/bench_chroma.py [--per-tenant 500 2000 5000]
Every size fills a new collection with 4 tenants of random 384-number vectors, 20 documents each.
"""

import argparse
import asyncio
import random
import tempfile
import time

import numpy as np
from docite_ai.types import PageChunk
from docite_ai.vectorstore import ChromaVectorStore

TENANTS, DOCUMENTS, QUERIES = 4, 20, 200
rng = np.random.default_rng(7)


def vectors(count: int) -> list[list[float]]:
    raw = rng.normal(size=(count, 384))
    return (raw / np.linalg.norm(raw, axis=1, keepdims=True)).tolist()


def ms(samples: list[float]) -> str:
    ordered = sorted(samples)
    return f"{ordered[len(ordered) // 2] * 1000:.1f} / {ordered[int(len(ordered) * 0.95)] * 1000:.1f}"


async def measure(per_tenant: int) -> str:
    # ignore_cleanup_errors: Chroma keeps its files open on Windows until the process ends.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        store = ChromaVectorStore(folder, "bench")
        per_document = per_tenant // DOCUMENTS
        writes, reads, leaks = [], [], 0
        for tenant in range(TENANTS):
            for document in range(DOCUMENTS):
                chunks = [
                    PageChunk("x" * 1000, f"{tenant}-{document}", "a.pdf", 1, index)
                    for index in range(per_document)
                ]
                batch = vectors(per_document)
                started = time.perf_counter()
                await store.upsert(chunks, batch, str(tenant))
                writes.append((time.perf_counter() - started) / per_document)
        for vector in vectors(QUERIES):
            tenant = random.randrange(TENANTS)
            own = [f"{tenant}-{document}" for document in range(DOCUMENTS)]
            started = time.perf_counter()
            hits = await store.search(vector, str(tenant), 30, own)
            reads.append(time.perf_counter() - started)
            assert len(hits) == 30
            leaks += sum(hit.chunk.document_id not in own for hit in hits)
        return f"| {per_tenant * TENANTS} | {ms(writes)} | {ms(reads)} | {leaks} |"


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--per-tenant", type=int, nargs="+", default=[500, 2000, 5000])
    print("| Chunks | Write per chunk p50 / p95 (ms) | Search p50 / p95 (ms) | Leaks |")
    print("|---|---|---|---|")
    for per_tenant in parser.parse_args().per_tenant:
        print(await measure(per_tenant), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
