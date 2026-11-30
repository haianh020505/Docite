"""AI pipeline configuration.

Provider choices are intentionally local/low-cost for the course project:
FastEmbed for embeddings and Groq for generation.
"""

import os
from pathlib import Path

from pydantic import BaseModel, Field


class AIConfig(BaseModel):
    chunk_size_tokens: int = 105
    chunk_overlap_tokens: int = 18
    top_k_dense: int = 12
    top_k_sparse: int = 12
    top_k_rerank: int = 5
    # e5-small, dense only; calibrated in docs/reports/phase-1-embedder.md (Phase 3: reranker).
    no_source_threshold: float = 0.80
    embedding_model: str = "intfloat/multilingual-e5-small"
    # Vectors of different embedders cannot share a collection; bump with the embedder.
    # Bump chunker_version together with it: only chunker_version selects documents
    # for re-ingest, so a collection bump alone leaves old documents without vectors.
    chroma_collection: str = "docite_chunks_v2"
    # Stored on documents.chunker_version; outdated documents are re-ingested.
    chunker_version: int = 1
    generation_model: str = Field(
        default_factory=lambda: os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    )
    chroma_dir: Path = Field(
        default_factory=lambda: Path(os.getenv("CHROMA_DIR", "./storage/chroma"))
    )
    max_answer_tokens: int = 1024
    prompt_language: str = "vi"


AI_CONFIG = AIConfig()
