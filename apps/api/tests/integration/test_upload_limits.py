"""Upload limits: size per file, documents and bytes per tenant, and a race for the last slot."""

import asyncio
import uuid

import pytest
from sqlalchemy import select, update
from starlette.datastructures import UploadFile

from app.models.organization import Tenant

from .test_document_delete import context, quota  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]

MAX_FILE_BYTES = 20 * 1024 * 1024


def pdf(size):
    return (b"%PDF-1.4 " + uuid.uuid4().bytes).ljust(size, b"0")


async def post(client, headers, size):
    return await client.post(
        "/v1/documents",
        headers=headers,
        files={"file": ("a.pdf", pdf(size), "application/pdf")},
    )


async def limit(factory, tenant_id, **values):
    async with factory() as session:
        await session.execute(
            update(Tenant).where(Tenant.id == uuid.UUID(tenant_id)).values(**values)
        )
        await session.commit()


async def test_file_size_limit_is_inclusive(context):  # noqa: F811
    client, _, headers, *_ = context

    assert (await post(client, headers, MAX_FILE_BYTES)).status_code == 201
    assert (await post(client, headers, MAX_FILE_BYTES + 1)).status_code == 413
    assert (await quota(client, headers))["storage_used_bytes"] == MAX_FILE_BYTES


async def test_storage_limit_is_inclusive(context):  # noqa: F811
    client, factory, headers, tenant_id, *_ = context
    await limit(factory, tenant_id, storage_quota_bytes=1000)

    assert (await post(client, headers, 600)).status_code == 201
    assert (await post(client, headers, 401)).status_code == 413
    assert (await post(client, headers, 400)).status_code == 201
    assert (await quota(client, headers))["storage_used_bytes"] == 1000


async def test_simultaneous_uploads_cannot_pass_the_document_limit(context):  # noqa: F811
    client, factory, headers, tenant_id, *_ = context
    await limit(factory, tenant_id, max_documents=2)
    assert (await post(client, headers, 100)).status_code == 201

    # Holding the tenant row makes every upload reach its quota check before any can finish.
    async with factory() as session:
        await session.execute(
            select(Tenant.id).where(Tenant.id == uuid.UUID(tenant_id)).with_for_update()
        )
        uploads = [asyncio.create_task(post(client, headers, 100)) for _ in range(5)]
        await asyncio.sleep(1)
        assert not any(upload.done() for upload in uploads)
    responses = await asyncio.gather(*uploads)

    assert sorted(r.status_code for r in responses) == [201, 413, 413, 413, 413]
    used = await quota(client, headers)
    assert (used["document_count"], used["storage_used_bytes"]) == (2, 200)


async def test_oversized_file_is_refused_without_reading_it(context, monkeypatch):  # noqa: F811
    client, _, headers, *_ = context

    async def read(*_):
        raise AssertionError("the whole file was read into memory")

    monkeypatch.setattr(UploadFile, "read", read)

    assert (await post(client, headers, MAX_FILE_BYTES + 1)).status_code == 413
