"""Public RAG pipeline contract.

The API layer supplies tenant_id explicitly. No tenant-scoped operation has a
fallback tenant, preventing accidental cross-tenant access.
"""

import asyncio

import fitz
from fastembed import TextEmbedding

from docite_ai.config import AI_CONFIG
from docite_ai.embeddings import register_e5_small
from docite_ai.types import Answer, Citation, PageChunk, RetrievedChunk
from docite_ai.vectorstore import ChromaVectorStore

# e5 models are trained with these prefixes; stored chunk text stays unprefixed.
QUERY_PREFIX = "query: "
PASSAGE_PREFIX = "passage: "

register_e5_small()
_embedder = TextEmbedding(model_name=AI_CONFIG.embedding_model)
_vector_store = ChromaVectorStore(
    path=str(AI_CONFIG.chroma_dir), collection_name=AI_CONFIG.chroma_collection
)


def _extract_chunks(
    file_bytes: bytes, document_id: str, filename: str
) -> tuple[list[PageChunk], int]:
    document = fitz.open(stream=file_bytes, filetype="pdf")
    chunks: list[PageChunk] = []
    index = 0
    for page_number, page in enumerate(document, start=1):
        text = page.get_text("text").strip()
        if not text:
            continue
        words = text.split()
        size = AI_CONFIG.chunk_size_tokens
        overlap = AI_CONFIG.chunk_overlap_tokens
        step = max(1, size - overlap)
        for start in range(0, len(words), step):
            content = " ".join(words[start : start + size]).strip()
            if content:
                chunks.append(PageChunk(content, document_id, filename, page_number, index))
                index += 1
            if start + size >= len(words):
                break
    return chunks, document.page_count


async def ingest_document(
    document_id: str,
    tenant_id: str,
    filename: str,
    file_bytes: bytes,
) -> tuple[list[PageChunk], int]:
    """Extract, chunk, embed and store vectors; return the chunks and the PDF page count.

    The caller persists the returned chunk text. No vectors are written for a PDF without text.
    """
    # CPU-bound parsing/embedding runs in a thread so the API event loop stays responsive.
    chunks, page_count = await asyncio.to_thread(_extract_chunks, file_bytes, document_id, filename)
    if not chunks:
        return chunks, page_count
    passages = [PASSAGE_PREFIX + c.text for c in chunks]
    embeddings = await asyncio.to_thread(lambda: list(_embedder.embed(passages)))
    await _vector_store.upsert(chunks, [vector.tolist() for vector in embeddings], tenant_id)
    return chunks, page_count


async def delete_document_vectors(document_id: str, tenant_id: str) -> None:
    """Remove every vector of one tenant document."""
    await _vector_store.delete_document(document_id, tenant_id)


async def list_document_vector_ids(tenant_id: str) -> set[str]:
    """Return the IDs of documents that still have vectors in one tenant."""
    return await _vector_store.list_document_ids(tenant_id)


def _refusal() -> Answer:
    return Answer(
        text="Tôi không tìm thấy thông tin này trong tài liệu của bạn.",
        citations=[],
        has_source=False,
    )


async def retrieve(question: str, tenant_id: str, document_ids: list[str]) -> list[RetrievedChunk]:
    """Return the tenant's chunks above the relevance threshold, best first."""
    if not document_ids:
        return []
    query_embedding = next(_embedder.embed([QUERY_PREFIX + question])).tolist()
    retrieved = await _vector_store.search(
        query_embedding, tenant_id, AI_CONFIG.top_k_dense, document_ids
    )
    return [item for item in retrieved if item.score >= AI_CONFIG.no_source_threshold]


async def answer_question(question: str, tenant_id: str, document_ids: list[str]) -> Answer:
    """Answer from the tenant's documents listed in document_ids (the API passes ready ones)."""
    from groq import AsyncGroq

    retrieved = await retrieve(question, tenant_id, document_ids)
    if not retrieved:
        return _refusal()

    context = "\n\n".join(
        f"[{item.chunk.filename}, trang {item.chunk.page_number}]\n{item.chunk.text}"
        for item in retrieved[: AI_CONFIG.top_k_rerank]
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
                    "nói không tìm thấy thông tin."
                ),
            },
            {"role": "user", "content": f"Context:\n{context}\n\nCâu hỏi: {question}"},
        ],
    )
    citations = [
        Citation(
            item.chunk.document_id,
            item.chunk.filename,
            item.chunk.page_number,
            item.chunk.text[:240],
        )
        for item in retrieved[: AI_CONFIG.top_k_rerank]
    ]
    return Answer(
        text=response.choices[0].message.content or "",
        citations=citations,
        has_source=True,
    )
