"""Concurrent demotion/deactivation must never leave a tenant without an active admin."""

import asyncio
import uuid

import httpx
import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.session import get_session
from app.main import app
from app.models.organization import Tenant
from app.models.user import User

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture
async def context():
    engine = create_async_engine(settings.database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    tenant_ids = []

    async def session_override():
        async with factory() as session:
            try:
                yield session
            except BaseException:
                await session.rollback()
                raise

    app.dependency_overrides[get_session] = session_override
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://testserver"
    ) as client:
        yield client, factory, tenant_ids
    app.dependency_overrides.pop(get_session, None)
    async with factory() as session:
        await session.execute(delete(Tenant).where(Tenant.id.in_(tenant_ids)))
        await session.commit()
    await engine.dispose()


async def two_admins(client, tenant_ids):
    owner = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Admin race test",
            "email": f"{uuid.uuid4()}@race.test",
            "password": "password-123",
        },
    )
    assert owner.status_code == 201
    body = owner.json()
    tenant_ids.append(uuid.UUID(body["tenant"]["id"]))
    owner_headers = {"Authorization": f"Bearer {body['access_token']}"}
    invite = await client.post("/v1/members/invites", headers=owner_headers, json={"role": "admin"})
    assert invite.status_code == 201
    second = await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": invite.json()["code"],
            "email": f"{uuid.uuid4()}@race.test",
            "password": "password-123",
        },
    )
    assert second.status_code == 201
    assert second.json()["user"]["role"] == "admin"
    return (
        (owner_headers, body["user"]["id"]),
        ({"Authorization": f"Bearer {second.json()['access_token']}"}, second.json()["user"]["id"]),
        body["tenant"]["id"],
    )


@pytest.mark.parametrize("action", ["demote", "deactivate"])
async def test_two_admins_removing_each_other_keeps_one_admin(context, action):
    client, factory, tenant_ids = context
    (a_headers, a_id), (b_headers, b_id), tenant_id = await two_admins(client, tenant_ids)

    def remove(headers, target):
        if action == "demote":
            return client.patch(
                f"/v1/members/{target}/role", headers=headers, json={"role": "member"}
            )
        return client.delete(f"/v1/members/{target}", headers=headers)

    results = await asyncio.gather(remove(a_headers, b_id), remove(b_headers, a_id))

    codes = [r.status_code for r in results]
    assert codes.count(200 if action == "demote" else 204) == 1
    # The loser is stopped either by the lock (409) or, if the winner already committed,
    # by the database-backed auth check (403 demoted / 401 deactivated).
    assert sum(code in (401, 403, 409) for code in codes) == 1
    async with factory() as session:
        active_admins = await session.scalar(
            select(func.count())
            .select_from(User)
            .where(
                User.tenant_id == uuid.UUID(tenant_id),
                User.role == "admin",
                User.is_active.is_(True),
            )
        )
    assert active_admins == 1


async def test_last_admin_cannot_demote_or_deactivate_self(context):
    client, _, tenant_ids = context
    (a_headers, a_id), (b_headers, b_id), _ = await two_admins(client, tenant_ids)
    assert (
        await client.patch(f"/v1/members/{b_id}/role", headers=a_headers, json={"role": "member"})
    ).status_code == 200
    assert (
        await client.patch(f"/v1/members/{a_id}/role", headers=a_headers, json={"role": "member"})
    ).status_code == 409
    assert (await client.delete(f"/v1/members/{a_id}", headers=a_headers)).status_code == 409


async def test_old_token_loses_admin_rights_right_after_demotion(context):
    client, _, tenant_ids = context
    (a_headers, _), (b_headers, b_id), _ = await two_admins(client, tenant_ids)
    assert (await client.get("/v1/members", headers=b_headers)).status_code == 200
    assert (
        await client.patch(f"/v1/members/{b_id}/role", headers=a_headers, json={"role": "member"})
    ).status_code == 200
    # Same, still unexpired token: role is now read from the database.
    assert (await client.get("/v1/members", headers=b_headers)).status_code == 403
    assert (await client.get("/v1/documents", headers=b_headers)).status_code == 200


async def test_old_token_is_rejected_right_after_deactivation(context):
    client, _, tenant_ids = context
    (a_headers, _), (b_headers, b_id), _ = await two_admins(client, tenant_ids)
    assert (await client.delete(f"/v1/members/{b_id}", headers=a_headers)).status_code == 204
    assert (await client.get("/v1/documents", headers=b_headers)).status_code == 401
    assert (await client.get("/v1/chat/sessions", headers=b_headers)).status_code == 401
    assert (
        await client.post(f"/v1/members/{b_id}/reactivate", headers=a_headers)
    ).status_code == 200
    assert (await client.get("/v1/documents", headers=b_headers)).status_code == 200
