"""Public RAG pipeline contract.

The API layer supplies tenant_id explicitly. No tenant-scoped operation has a
fallback tenant, preventing accidental cross-tenant access.
"""

import asyncio
import logging
import re
import unicodedata

from docite_ai.chunking import build_header, chunk_document
from docite_ai.citations import MARKER, number_citations
from docite_ai.config import AI_CONFIG
from docite_ai.embeddings import embedder
from docite_ai.retrieval.hybrid import fuse
from docite_ai.retrieval.rerank import may_refuse, rerank
from docite_ai.types import Answer, Citation, DocType, PageChunk, RetrievedChunk
from docite_ai.vectorstore import ChromaVectorStore

# e5 models are trained with these prefixes; stored chunk text stays unprefixed.
# Both sides are embedded in lowercase, because e5-small scores ALL-CAPS headings and table
# labels lower against a normal-case question (docs/reports/phase-2b-procedure-report-chunking.md).
# shortcut: chunk budgets count original-case tokens, so a rare chunk passes 512 in lowercase and
# its tail is not embedded (2 of 9,067 in the eval); count lowercase if that share grows.
QUERY_PREFIX = "query: "
PASSAGE_PREFIX = "passage: "
# FastEmbed's default batch (256) of ~500-token passages asks ONNX for a ~3 GB attention
# buffer and fails; on t1-d2, batches of 8 to 64 embed equally fast.
EMBED_BATCH_SIZE = 8

logger = logging.getLogger(__name__)

_embedder = embedder()
# One question at a time: simultaneous first questions would each load the model (about 500 MB),
# and parallel reranking needs more memory without being faster on one CPU.
_rerank_lock = asyncio.Lock()
_vector_store = ChromaVectorStore(
    path=str(AI_CONFIG.chroma_dir), collection_name=AI_CONFIG.chroma_collection
)


def _extract_chunks(
    file_bytes: bytes, document_id: str, filename: str, doc_type: DocType | None
) -> tuple[list[PageChunk], int, DocType, str]:
    pieces, page_count, applied, title = chunk_document(file_bytes, filename, doc_type)
    chunks = [
        PageChunk(p.text, document_id, filename, p.page_number, index, p.page_end, p.section_path)
        for index, p in enumerate(pieces)
    ]
    return chunks, page_count, applied, title


async def ingest_document(
    document_id: str,
    tenant_id: str,
    filename: str,
    file_bytes: bytes,
    doc_type: DocType | None = None,
) -> tuple[list[PageChunk], int, DocType]:
    """Chunk by document type, embed and store vectors; return chunks, page count, applied type.

    doc_type None auto-detects the type. The caller persists the returned chunk text, which
    excludes the embedded header. No vectors are written for a PDF without text.
    """
    # CPU-bound parsing/embedding runs in a thread so the API event loop stays responsive.
    chunks, page_count, applied, title = await asyncio.to_thread(
        _extract_chunks, file_bytes, document_id, filename, doc_type
    )
    if not chunks:
        return chunks, page_count, applied

    def embed() -> list:
        passages = [
            PASSAGE_PREFIX + f"{build_header(title, c.section_path)}\n{c.text}".lower()
            for c in chunks
        ]
        return list(_embedder.embed(passages, batch_size=EMBED_BATCH_SIZE))

    embeddings = await asyncio.to_thread(embed)
    await _vector_store.upsert(chunks, [vector.tolist() for vector in embeddings], tenant_id)
    return chunks, page_count, applied


async def delete_document_vectors(document_id: str, tenant_id: str) -> None:
    """Remove every vector of one tenant document."""
    await _vector_store.delete_document(document_id, tenant_id)


async def list_document_vector_ids(tenant_id: str) -> set[str]:
    """Return the IDs of documents that still have vectors in one tenant."""
    return await _vector_store.list_document_ids(tenant_id)


def _refusal() -> Answer:
    return Answer(
        text="Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.",
        citations=[],
        has_source=False,
    )


async def retrieve(question: str, tenant_id: str, document_ids: list[str]) -> list[RetrievedChunk]:
    """Return the tenant's best chunks by meaning and by exact words, in the reranker's order.

    Empty when the reranker scores even the best chunk below the relevance threshold, unless the
    question has several clauses.
    """
    if not document_ids:
        return []
    question = unicodedata.normalize("NFC", question)  # stored text is NFC
    query_embedding = next(_embedder.embed([QUERY_PREFIX + question.lower()])).tolist()
    dense = await _vector_store.search(
        query_embedding, tenant_id, AI_CONFIG.top_k_dense, document_ids
    )
    sparse = await _vector_store.sparse_search(
        question, tenant_id, AI_CONFIG.top_k_sparse, document_ids
    )
    fused = fuse(dense, sparse, AI_CONFIG.top_k_fused)
    if not fused:
        return []
    try:
        async with _rerank_lock:
            ranked = await asyncio.to_thread(rerank, question, fused)
    except Exception:
        # A fused score says nothing about relevance, so the model decides whether to answer.
        logger.exception("reranking failed; using the fused order")
        return fused
    refused = ranked[0].score < AI_CONFIG.no_source_threshold and may_refuse(question)
    return [] if refused else ranked


# The prompt below makes the model say "không tìm thấy thông tin". Only a reply that is that one
# sentence, without a "but", counts, so a partial answer keeps its sources. A dot inside a word
# (TP.HCM) is allowed.
# shortcut: known wordings only. Another not-found wording keeps its sources, and a one-sentence
# partial answer joined by other words loses them; have the model return a flag if either shows up.
_NOT_FOUND = re.compile(
    r"(?:tôi )?không tìm thấy thông tin(?:(?!;|nhưng|tuy nhiên)[^.!?\n]|\.(?=\S))*[.!?]?",
    re.IGNORECASE,
)


async def answer_question(question: str, tenant_id: str, document_ids: list[str]) -> Answer:
    """Answer from the tenant's documents listed in document_ids (the API passes ready ones)."""
    from groq import AsyncGroq

    retrieved = await retrieve(question, tenant_id, document_ids)
    if not retrieved:
        return _refusal()

    passages = [item.chunk for item in retrieved[: AI_CONFIG.top_k_rerank]]
    context = "\n\n".join(
        f"[[{number}]] [{', '.join(filter(None, [chunk.filename, chunk.section_path]))}, "
        f"trang {chunk.page_number}]\n{chunk.text}"
        for number, chunk in enumerate(passages, start=1)
    )
    client = AsyncGroq()
    response = await client.chat.completions.create(
        model=AI_CONFIG.generation_model,
        temperature=0,
        max_tokens=AI_CONFIG.max_answer_tokens,
        messages=[
            {
                "role": "system",
                "content": (
                    "Chỉ trả lời từ context. Nếu context không đủ, "
                    "nói không tìm thấy thông tin. "
                    "Mỗi đoạn trong context bắt đầu bằng số của nó, dạng [[n]]. "
                    "Ngay sau mỗi câu trong câu trả lời, ghi số của các đoạn chứng minh câu đó, "
                    "ví dụ [[1]] hoặc [[1]][[3]]. Chỉ dùng các số có trong context."
                ),
            },
            {"role": "user", "content": f"Context:\n{context}\n\nCâu hỏi: {question}"},
        ],
    )
    text, used = number_citations(response.choices[0].message.content or "", len(passages))
    if _NOT_FOUND.fullmatch(MARKER.sub("", text).strip()):
        return _refusal()
    # Without a valid number the source is unknown, so every passage sent is returned.
    cited = [passages[index] for index in used] or passages
    citations = [
        Citation(
            chunk.document_id,
            chunk.filename,
            chunk.page_number,
            chunk.text,
            chunk.chunk_index,
            chunk.section_path,
        )
        for chunk in cited
    ]
    return Answer(text=text, citations=citations, has_source=True)
