"""AI pipeline configuration.

Provider choices are intentionally local/low-cost for the course project:
FastEmbed for embeddings and Groq for generation.
"""

import os
from pathlib import Path

from pydantic import BaseModel, Field


class AIConfig(BaseModel):
    # Budgets in e5-small tokens, read at call time so the eval can override them.
    legal_max_tokens: int = 448
    slides_max_tokens: int = 448
    table_target_tokens: int = 448  # table rows per chunk in report
    general_max_tokens: int = 256  # Phase 2 eval: t1–t3 Recall@5 0.948 at 256, 0.906 at 448
    # passage: + header + "\n" + a 448-token chunk + special tokens stays within e5's 512.
    header_max_tokens: int = 48
    top_k_dense: int = 30
    top_k_sparse: int = 30
    top_k_fused: int = 8  # kept after fusing both searches, then reranked
    top_k_rerank: int = 5  # passages sent to the model
    # Lowest reranker score of the best passage; calibrated for reranker_model in
    # docs/reports/phase-3b-reranker-refusal.md.
    no_source_threshold: float = -2.4
    embedding_model: str = "intfloat/multilingual-e5-small"
    # Not an environment variable: no_source_threshold belongs to this model.
    reranker_model: str = "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1"
    # Vectors of different embedders cannot share a collection; bump with the embedder.
    # Bump chunker_version together with it: only chunker_version selects documents
    # for re-ingest, so a collection bump alone leaves old documents without vectors.
    chroma_collection: str = "docite_chunks_v2"
    # Stored on documents.chunker_version; outdated documents are re-ingested.
    chunker_version: int = 3
    generation_model: str = Field(
        default_factory=lambda: os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    )
    chroma_dir: Path = Field(
        default_factory=lambda: Path(os.getenv("CHROMA_DIR", "./storage/chroma"))
    )
    max_answer_tokens: int = 1024
    prompt_language: str = "vi"


AI_CONFIG = AIConfig()
