"""Smoke tests for tenant context validation."""

import uuid

import pytest
from fastapi import HTTPException

from app.api.deps import get_tenant_id


@pytest.mark.asyncio
async def test_tenant_id_is_parsed_from_authenticated_context() -> None:
    tenant_id = uuid.uuid4()

    assert await get_tenant_id({"tenant_id": str(tenant_id)}) == tenant_id


@pytest.mark.asyncio
async def test_missing_tenant_context_is_rejected() -> None:
    with pytest.raises(HTTPException) as error:
        await get_tenant_id({})

    assert error.value.status_code == 401


@pytest.mark.asyncio
async def test_invalid_tenant_context_is_rejected() -> None:
    with pytest.raises(HTTPException) as error:
        await get_tenant_id({"tenant_id": "not-a-uuid"})

    assert error.value.status_code == 401
