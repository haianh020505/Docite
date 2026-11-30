"""Invitation lifecycle, recovery, tenant boundaries and concurrent registration."""

import asyncio
import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.session import get_session
from app.main import app
from app.models.invite import Invite
from app.models.organization import Tenant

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

        async def owner():
            response = await client.post(
                "/v1/auth/register",
                json={
                    "tenant_name": "Invite lifecycle test",
                    "email": f"{uuid.uuid4()}@invites.test",
                    "password": "password-123",
                },
            )
            assert response.status_code == 201
            body = response.json()
            tenant_ids.append(uuid.UUID(body["tenant"]["id"]))
            return {"Authorization": f"Bearer {body['access_token']}"}, body

        yield client, factory, owner
    app.dependency_overrides.pop(get_session, None)
    async with factory() as session:
        await session.execute(delete(Tenant).where(Tenant.id.in_(tenant_ids)))
        await session.commit()
    await engine.dispose()


async def create(client, headers, role="member"):
    response = await client.post("/v1/members/invites", headers=headers, json={"role": role})
    assert response.status_code == 201, response.text
    return response.json()


async def join(client, code, email=None):
    return await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": code,
            "email": email or f"{uuid.uuid4()}@invites.test",
            "password": "password-123",
            "role": "admin",
        },
    )


async def listed(client, headers, invite_id):
    response = await client.get("/v1/members/invites", headers=headers)
    assert response.status_code == 200
    return next(item for item in response.json()["items"] if item["id"] == invite_id)


async def test_member_code_reusable_recoverable_and_counted(context):
    client, factory, owner = context
    headers, _ = await owner()
    invite = await create(client, headers)
    first = await join(client, invite["code"])
    second = await join(client, invite["code"])
    assert first.status_code == second.status_code == 201
    assert second.json()["user"]["role"] == "member"
    row = await listed(client, headers, invite["id"])
    assert row["status"] == "active"
    assert row["is_reusable"] is True
    assert row["use_count"] == 2
    assert row["code_available"] is True
    assert "code" not in row and "code_hash" not in row and "code_ciphertext" not in row
    expires = datetime.fromisoformat(row["expires_at"])
    assert (
        timedelta(days=7) - timedelta(minutes=1) < expires - datetime.now(UTC) <= timedelta(days=7)
    )
    for _ in range(2):
        revealed = await client.get(f"/v1/members/invites/{invite['id']}/code", headers=headers)
        assert revealed.status_code == 200
        assert revealed.json() == {"code": invite["code"]}
        assert revealed.headers["cache-control"] == "no-store"
    async with factory() as session:
        stored = await session.get(Invite, uuid.UUID(invite["id"]))
        assert stored.code_hash == hashlib.sha256(invite["code"].encode()).hexdigest()
        assert invite["code"] not in stored.code_ciphertext


@pytest.mark.parametrize("role,successes,status", [("member", 4, "active"), ("admin", 1, "used")])
async def test_concurrent_claims(context, role, successes, status):
    client, _, owner = context
    headers, _ = await owner()
    invite = await create(client, headers, role)
    results = await asyncio.gather(*(join(client, invite["code"]) for _ in range(4)))
    assert sum(result.status_code == 201 for result in results) == successes
    assert all(result.status_code in (201, 400) for result in results)
    row = await listed(client, headers, invite["id"])
    assert row["use_count"] == successes
    assert row["status"] == status
    assert row["code_available"] is (role == "member")
    if role == "admin":
        assert (
            await client.get(f"/v1/members/invites/{invite['id']}/code", headers=headers)
        ).status_code == 410


async def test_duplicate_email_does_not_increment_count(context):
    client, _, owner = context
    headers, _ = await owner()
    invite = await create(client, headers)
    email = f"{uuid.uuid4()}@invites.test"
    results = await asyncio.gather(
        join(client, invite["code"], email), join(client, invite["code"], email)
    )
    assert sorted(result.status_code for result in results) == [201, 409]
    assert (await listed(client, headers, invite["id"]))["use_count"] == 1


@pytest.mark.parametrize("inactive", ["expired", "revoked"])
async def test_inactive_codes_cannot_join_or_reveal(context, inactive):
    client, factory, owner = context
    headers, _ = await owner()
    invite = await create(client, headers)
    if inactive == "expired":
        async with factory() as session:
            await session.execute(
                update(Invite)
                .where(Invite.id == uuid.UUID(invite["id"]))
                .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
            )
            await session.commit()
    else:
        assert (
            await client.delete(f"/v1/members/invites/{invite['id']}", headers=headers)
        ).status_code == 204
    assert (
        await client.get(f"/v1/members/invites/{invite['id']}/code", headers=headers)
    ).status_code == 410
    rejected = await join(client, invite["code"])
    assert rejected.status_code == 400
    assert rejected.json()["detail"] == "Mã mời không hợp lệ hoặc đã hết hạn."
    row = await listed(client, headers, invite["id"])
    assert row["status"] == inactive and row["code_available"] is False
    assert row["use_count"] == 0


async def test_reveal_and_management_require_same_tenant_admin(context):
    client, _, owner = context
    headers, _ = await owner()
    other_headers, _ = await owner()
    invite = await create(client, headers)
    member = await join(client, invite["code"])
    member_headers = {"Authorization": f"Bearer {member.json()['access_token']}"}
    path = f"/v1/members/invites/{invite['id']}"
    assert (await client.get(path + "/code")).status_code == 401
    assert (await client.get(path + "/code", headers=member_headers)).status_code == 403
    assert (await client.get(path + "/code", headers=other_headers)).status_code == 404
    assert (await client.delete(path, headers=other_headers)).status_code == 404
    assert (
        await client.post("/v1/members/invites", headers=member_headers, json={})
    ).status_code == 403
    assert (await client.get("/v1/members/invites", headers=member_headers)).status_code == 403
    other_list = await client.get("/v1/members/invites", headers=other_headers)
    assert other_list.json()["items"] == []


async def test_legacy_invites_stay_single_use_and_cannot_be_recovered(context):
    client, factory, owner = context
    headers, body = await owner()
    code = uuid.uuid4().hex
    async with factory() as session:
        legacy = Invite(
            tenant_id=uuid.UUID(body["tenant"]["id"]),
            created_by=uuid.UUID(body["user"]["id"]),
            code_hash=hashlib.sha256(code.encode()).hexdigest(),
            role="member",
            expires_at=datetime.now(UTC) + timedelta(days=1),
        )
        session.add(legacy)
        await session.commit()
        invite_id = str(legacy.id)
    row = await listed(client, headers, invite_id)
    assert row["is_reusable"] is False and row["code_available"] is False
    assert (
        await client.get(f"/v1/members/invites/{invite_id}/code", headers=headers)
    ).status_code == 409
    assert (await join(client, code)).status_code == 201
    assert (await join(client, code)).status_code == 400


async def test_missing_or_wrong_encryption_key_fails_closed(context, monkeypatch):
    client, _, owner = context
    headers, _ = await owner()
    invite = await create(client, headers)
    monkeypatch.setattr(settings, "invite_encryption_key", "")
    assert (await client.post("/v1/members/invites", headers=headers, json={})).status_code == 503
    assert (
        await client.get(f"/v1/members/invites/{invite['id']}/code", headers=headers)
    ).status_code == 503
    # Listing, revoking and joining do not depend on being able to decrypt.
    assert (await listed(client, headers, invite["id"]))["status"] == "active"
    assert (await join(client, invite["code"])).status_code == 201
    from cryptography.fernet import Fernet

    monkeypatch.setattr(settings, "invite_encryption_key", Fernet.generate_key().decode())
    response = await client.get(f"/v1/members/invites/{invite['id']}/code", headers=headers)
    assert response.status_code == 503
    assert invite["code"] not in response.text
