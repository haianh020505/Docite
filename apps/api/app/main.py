"""FastAPI application factory and process lifecycle."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import auth, chat, documents, health, members
from app.core.config import settings
from app.core.logging import configure_logging
from app.db.session import dispose_engine
from app.workers.ingest_document import recover_interrupted_documents, sweep_orphan_vectors


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Recover ingestion and sweep orphan vectors on start; release resources on stop."""
    configure_logging()
    await recover_interrupted_documents()
    # After recovery: it fails processing documents, whose vectors the sweep then removes.
    await sweep_orphan_vectors()
    yield
    await dispose_engine()


def create_app() -> FastAPI:
    application = FastAPI(
        title="Docite API",
        version="0.1.0",
        description="Multi-tenant Document QA SaaS API",
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(health.router, prefix="/health", tags=["health"])
    application.include_router(auth.router, prefix="/v1/auth", tags=["auth"])
    application.include_router(documents.router, prefix="/v1/documents", tags=["documents"])
    application.include_router(chat.router, prefix="/v1/chat", tags=["chat"])
    application.include_router(members.router, prefix="/v1/members", tags=["members"])
    return application


app = create_app()
