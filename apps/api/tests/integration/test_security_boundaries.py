"""Required security tests: auth, roles, tenant isolation and user-private chat over the API."""

import base64
import uuid

import httpx
import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.v1 import documents as documents_api
from app.core.config import settings
from app.db.session import get_session
from app.main import app
from app.models.organization import Tenant

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture
async def context(tmp_path, monkeypatch):
    engine = create_async_engine(settings.database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    tenant_ids = []

    async def no_ingestion(*_args):
        return None

    monkeypatch.setattr(settings, "upload_dir", tmp_path)
    monkeypatch.setattr(documents_api, "ingest_document", no_ingestion)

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
        yield client, tenant_ids
    app.dependency_overrides.pop(get_session, None)
    async with factory() as session:
        await session.execute(delete(Tenant).where(Tenant.id.in_(tenant_ids)))
        await session.commit()
    await engine.dispose()


def bearer(body):
    return {"Authorization": f"Bearer {body['access_token']}"}


async def tenant_with_member(client, tenant_ids):
    """Return (admin_headers, admin_id, member_headers, member_id) for a fresh tenant."""
    owner = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Security test",
            "email": f"{uuid.uuid4()}@security.test",
            "password": "password-123",
        },
    )
    assert owner.status_code == 201
    tenant_ids.append(uuid.UUID(owner.json()["tenant"]["id"]))
    invite = await client.post(
        "/v1/members/invites", headers=bearer(owner.json()), json={"role": "member"}
    )
    member = await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": invite.json()["code"],
            "email": f"{uuid.uuid4()}@security.test",
            "password": "password-123",
        },
    )
    assert member.status_code == 201
    return (
        bearer(owner.json()),
        owner.json()["user"]["id"],
        bearer(member.json()),
        member.json()["user"]["id"],
    )


@pytest.mark.parametrize(
    "method,path",
    [
        ("GET", "/v1/auth/me"),
        ("GET", "/v1/documents"),
        ("POST", "/v1/documents"),
        ("GET", f"/v1/documents/{uuid.uuid4()}"),
        ("GET", f"/v1/documents/{uuid.uuid4()}/chunks"),
        ("GET", f"/v1/documents/{uuid.uuid4()}/file"),
        ("PATCH", f"/v1/documents/{uuid.uuid4()}"),
        ("DELETE", f"/v1/documents/{uuid.uuid4()}"),
        ("GET", "/v1/chat/sessions"),
        ("POST", "/v1/chat/sessions"),
        ("GET", f"/v1/chat/sessions/{uuid.uuid4()}/messages"),
        ("GET", "/v1/members"),
        ("POST", "/v1/members/invites"),
        ("DELETE", f"/v1/members/{uuid.uuid4()}"),
    ],
)
async def test_no_auth_rejected(context, method, path):
    client, _ = context
    for headers in ({}, {"Authorization": "Bearer not-a-jwt"}):
        response = await client.request(method, path, headers=headers)
        assert response.status_code == 401, (method, path, headers, response.text)


async def test_forbidden_role_remove(context):
    client, tenant_ids = context
    _, admin_id, member_headers, member_id = await tenant_with_member(client, tenant_ids)

    for response in (
        await client.delete(f"/v1/members/{admin_id}", headers=member_headers),
        await client.patch(
            f"/v1/members/{admin_id}/role", headers=member_headers, json={"role": "member"}
        ),
        await client.patch(
            f"/v1/members/{member_id}/role", headers=member_headers, json={"role": "admin"}
        ),
        await client.post(f"/v1/members/{admin_id}/reactivate", headers=member_headers),
        await client.get("/v1/members", headers=member_headers),
    ):
        assert response.status_code == 403, response.text


async def test_last_admin_error_is_vietnamese(context):
    client, tenant_ids = context
    admin, admin_id, _, _ = await tenant_with_member(client, tenant_ids)

    response = await client.delete(f"/v1/members/{admin_id}", headers=admin)

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Tổ chức phải còn ít nhất một quản trị viên đang hoạt động."
    }


async def test_cross_tenant_documents_and_members(context):
    client, tenant_ids = context
    a_admin, a_admin_id, _, a_member_id = await tenant_with_member(client, tenant_ids)
    b_admin, _, _, _ = await tenant_with_member(client, tenant_ids)
    uploaded = await client.post(
        "/v1/documents",
        headers=a_admin,
        files={"file": ("a.pdf", b"%PDF-1.4 " + uuid.uuid4().bytes, "application/pdf")},
    )
    assert uploaded.status_code == 201
    document_id = uploaded.json()["id"]

    assert (await client.get("/v1/documents", headers=b_admin)).json()["items"] == []
    assert (await client.get(f"/v1/documents/{document_id}", headers=b_admin)).status_code == 404
    assert (await client.delete(f"/v1/documents/{document_id}", headers=b_admin)).status_code == 404
    members = (await client.get("/v1/members", headers=b_admin)).json()["items"]
    assert {a_admin_id, a_member_id}.isdisjoint(item["id"] for item in members)
    for response in (
        await client.delete(f"/v1/members/{a_member_id}", headers=b_admin),
        await client.patch(
            f"/v1/members/{a_admin_id}/role", headers=b_admin, json={"role": "member"}
        ),
        await client.post(f"/v1/members/{a_member_id}/reactivate", headers=b_admin),
    ):
        assert response.status_code == 404, response.text
    # Tenant A's document and admin are untouched.
    assert (await client.get(f"/v1/documents/{document_id}", headers=a_admin)).status_code == 200
    assert (await client.get("/v1/members", headers=a_admin)).status_code == 200


async def test_chat_is_private_to_its_owner_even_for_admins(context):
    client, tenant_ids = context
    a_admin, _, a_member, _ = await tenant_with_member(client, tenant_ids)
    b_admin, _, _, _ = await tenant_with_member(client, tenant_ids)
    created = await client.post("/v1/chat/sessions", headers=a_member)
    assert created.status_code == 201
    session_id = created.json()["id"]
    base = f"/v1/chat/sessions/{session_id}"

    for intruder in (a_admin, b_admin):
        listed = (await client.get("/v1/chat/sessions", headers=intruder)).json()["items"]
        assert session_id not in {item["id"] for item in listed}
        for response in (
            await client.get(f"{base}/messages", headers=intruder),
            await client.post(f"{base}/messages", headers=intruder, json={"content": "Hi?"}),
            await client.patch(base, headers=intruder, json={"title": "stolen"}),
            await client.delete(base, headers=intruder),
        ):
            assert response.status_code == 404, response.text

    assert (await client.get(f"{base}/messages", headers=a_member)).status_code == 200
    listed = (await client.get("/v1/chat/sessions", headers=a_member)).json()["items"]
    owned = [item for item in listed if item["id"] == session_id]
    assert len(owned) == 1 and owned[0]["title"] != "stolen"


async def test_token_with_another_tenant_is_rejected(context):
    client, tenant_ids = context
    a_admin, *_ = await tenant_with_member(client, tenant_ids)
    b_admin, *_ = await tenant_with_member(client, tenant_ids)
    header, payload, signature = a_admin["Authorization"].removeprefix("Bearer ").split(".")
    b_payload = b_admin["Authorization"].split(".")[1]
    unsigned = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()

    for token in (f"{header}.{b_payload}.{signature}", f"{unsigned}.{b_payload}."):
        forged = {"Authorization": f"Bearer {token}"}
        assert (await client.get("/v1/documents", headers=forged)).status_code == 401
    assert (await client.get("/v1/documents", headers=b_admin)).status_code == 200
