"""PostgreSQL integration checks for Week 2 schema and tenant isolation."""

import os
import uuid
from collections.abc import AsyncIterator

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.models.document import Document
from app.models.organization import Tenant
from app.models.user import User
from app.repositories.documents import list_documents

DATABASE_URL = os.getenv("DATABASE_URL", settings.database_url)


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(DATABASE_URL, pool_pre_ping=True)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session, session.begin():
        yield session
        await session.rollback()
    await engine.dispose()


@pytest.mark.integration
@pytest.mark.asyncio
async def test_cross_tenant_document_listing_is_scoped(db_session: AsyncSession) -> None:
    tenant_a = Tenant(name=f"Tenant A {uuid.uuid4()}")
    tenant_b = Tenant(name=f"Tenant B {uuid.uuid4()}")
    db_session.add_all([tenant_a, tenant_b])
    await db_session.flush()

    user_a = User(
        tenant_id=tenant_a.id,
        email=f"a-{uuid.uuid4()}@example.test",
        hashed_password="hash",
        role="admin",
    )
    user_b = User(
        tenant_id=tenant_b.id,
        email=f"b-{uuid.uuid4()}@example.test",
        hashed_password="hash",
        role="admin",
    )
    db_session.add_all([user_a, user_b])
    await db_session.flush()

    db_session.add_all(
        [
            Document(
                tenant_id=tenant_a.id,
                uploaded_by=user_a.id,
                filename="a.pdf",
                storage_path="tenant-a/a.pdf",
                size_bytes=1,
                content_hash=uuid.uuid4().hex,
            ),
            Document(
                tenant_id=tenant_b.id,
                uploaded_by=user_b.id,
                filename="b.pdf",
                storage_path="tenant-b/b.pdf",
                size_bytes=1,
                content_hash=uuid.uuid4().hex,
            ),
        ]
    )
    await db_session.flush()

    documents = await list_documents(db_session, tenant_a.id)

    assert [document.filename for document in documents] == ["a.pdf"]


@pytest.mark.integration
@pytest.mark.asyncio
async def test_database_rejects_cross_tenant_document_uploader(db_session: AsyncSession) -> None:
    tenant_a = Tenant(name=f"Tenant A {uuid.uuid4()}")
    tenant_b = Tenant(name=f"Tenant B {uuid.uuid4()}")
    db_session.add_all([tenant_a, tenant_b])
    await db_session.flush()

    user_b = User(
        tenant_id=tenant_b.id,
        email=f"b-{uuid.uuid4()}@example.test",
        hashed_password="hash",
        role="admin",
    )
    db_session.add(user_b)
    await db_session.flush()

    db_session.add(
        Document(
            tenant_id=tenant_a.id,
            uploaded_by=user_b.id,
            filename="cross-tenant.pdf",
            storage_path="tenant-a/cross-tenant.pdf",
            size_bytes=1,
            content_hash=uuid.uuid4().hex,
        )
    )

    with pytest.raises(IntegrityError, match="fk_documents_uploader_tenant"):
        await db_session.flush()
