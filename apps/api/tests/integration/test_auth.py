"""Integration coverage for the Week 3 authentication contract."""

import hashlib
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from http.cookies import SimpleCookie
from unittest.mock import patch

import httpx
import pytest
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_session
from app.main import app
from app.models.organization import Tenant
from app.models.password_reset_token import PasswordResetToken
from app.models.refresh_token import RefreshToken
from app.models.user import User

DATABASE_URL = settings.database_url


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(DATABASE_URL, pool_pre_ping=True)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


def _cookie_value(response: httpx.Response) -> str:
    cookies = SimpleCookie()
    cookies.load(response.headers["set-cookie"])
    return cookies["docite_refresh"].value


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncIterator[httpx.AsyncClient]:
    async def override_session() -> AsyncIterator[AsyncSession]:
        yield db_session

    app.dependency_overrides[get_session] = override_session
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://testserver"
    ) as test_client:
        yield test_client
    app.dependency_overrides.pop(get_session, None)
    # Only remove tenants created by these tests; never wipe a shared database.
    await db_session.execute(
        delete(Tenant).where(
            Tenant.id.in_(select(User.tenant_id).where(User.email.like("%@example.test")))
        )
    )
    await db_session.commit()


@pytest.mark.integration
@pytest.mark.asyncio
async def test_register_login_me_and_refresh_rotation(
    client: httpx.AsyncClient,
) -> None:
    email = f"auth-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Auth test",
            "email": email,
            "password": "correct horse battery staple",
        },
    )

    assert registered.status_code == 201
    body = registered.json()
    assert body["user"]["email"] == email
    assert body["user"]["role"] == "admin"
    assert body["tenant"]["name"] == "Auth test"
    assert registered.cookies.get("docite_refresh") is not None

    me = await client.get(
        "/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
    )
    assert me.status_code == 200
    assert me.json()["user"]["email"] == email

    login = await client.post(
        "/v1/auth/login", json={"email": email.upper(), "password": "correct horse battery staple"}
    )
    assert login.status_code == 200
    old_refresh = _cookie_value(login)
    rotated = await client.post(
        "/v1/auth/refresh", headers={"Cookie": f"docite_refresh={old_refresh}"}
    )
    assert rotated.status_code == 200
    assert rotated.json()["access_token"]
    new_refresh = _cookie_value(rotated)
    assert new_refresh != old_refresh

    replay = await client.post(
        "/v1/auth/refresh", headers={"Cookie": f"docite_refresh={old_refresh}"}
    )
    assert replay.status_code == 401
    rejected_after_reuse = await client.post(
        "/v1/auth/refresh", headers={"Cookie": f"docite_refresh={new_refresh}"}
    )
    assert rejected_after_reuse.status_code == 401


@pytest.mark.integration
@pytest.mark.asyncio
async def test_profile_update_trims_name_and_returns_it_from_me(
    client: httpx.AsyncClient,
) -> None:
    email = f"profile-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Profile test", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    token = registered.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    updated = await client.patch(
        "/v1/auth/profile",
        headers=headers,
        json={"display_name": "  Nguyen Van A  "},
    )

    assert updated.status_code == 200
    assert updated.json()["user"]["display_name"] == "Nguyen Van A"
    me = await client.get("/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["user"]["display_name"] == "Nguyen Van A"
    members = await client.get("/v1/members", headers=headers)
    assert members.status_code == 200
    assert members.json()["items"][0]["display_name"] == "Nguyen Van A"


@pytest.mark.integration
@pytest.mark.asyncio
async def test_profile_update_uses_jwt_user_and_rejects_invalid_names(
    client: httpx.AsyncClient,
) -> None:
    owner_email = f"profile-owner-{uuid.uuid4()}@example.test"
    other_email = f"profile-other-{uuid.uuid4()}@example.test"
    owner = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Profile boundary", "email": owner_email, "password": "password-123"},
    )
    other = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Other tenant", "email": other_email, "password": "password-123"},
    )
    assert owner.status_code == other.status_code == 201
    headers = {"Authorization": f"Bearer {owner.json()['access_token']}"}

    not_other = await client.patch(
        "/v1/auth/profile",
        headers=headers,
        json={"user_id": other.json()["user"]["id"], "display_name": "Owner"},
    )
    assert not_other.status_code == 200
    assert not_other.json()["user"]["id"] == owner.json()["user"]["id"]

    for invalid_name in ("", "   ", "x" * 101):
        response = await client.patch(
            "/v1/auth/profile",
            headers=headers,
            json={"display_name": invalid_name},
        )
        assert response.status_code == 422

    clear = await client.patch("/v1/auth/profile", headers=headers, json={"display_name": None})
    assert clear.status_code == 200
    assert clear.json()["user"]["display_name"] is None


@pytest.mark.integration
@pytest.mark.asyncio
async def test_change_password_requires_current_and_matching_passwords(
    client: httpx.AsyncClient,
) -> None:
    email = f"password-validation-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Password validation", "email": email, "password": "password-123"},
    )
    token = registered.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    wrong_current = await client.post(
        "/v1/auth/change-password",
        headers=headers,
        json={
            "current_password": "wrong-password",
            "new_password": "new-password-123",
            "confirm_password": "new-password-123",
        },
    )
    assert wrong_current.status_code == 400

    mismatch = await client.post(
        "/v1/auth/change-password",
        headers=headers,
        json={
            "current_password": "password-123",
            "new_password": "new-password-123",
            "confirm_password": "different-password-123",
        },
    )
    assert mismatch.status_code == 422


@pytest.mark.integration
@pytest.mark.asyncio
async def test_change_password_requires_otp_before_commit_and_completes(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"password-otp-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Password OTP", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    user_id = uuid.UUID(registered.json()["user"]["id"])
    first_refresh = _cookie_value(registered)
    headers = {"Authorization": f"Bearer {registered.json()['access_token']}"}
    captured: dict[str, str] = {}

    def capture(_: str, otp: str) -> None:
        captured["otp"] = otp

    with (
        patch.object(settings, "app_env", "development"),
        patch("app.api.v1.auth.send_password_reset_email", side_effect=capture),
    ):
        requested = await client.post(
            "/v1/auth/change-password",
            headers=headers,
            json={
                "current_password": "password-123",
                "new_password": "new-password-123",
                "confirm_password": "new-password-123",
            },
        )

    assert requested.status_code == 200
    assert captured["otp"] == "123456"
    assert (
        await client.post("/v1/auth/login", json={"email": email, "password": "new-password-123"})
    ).status_code == 401

    verified = await client.post(
        "/v1/auth/change-password/verify", headers=headers, json={"otp": "123456"}
    )
    assert verified.status_code == 200
    proof = verified.json()["recovery_proof"]

    completed = await client.post(
        "/v1/auth/change-password/complete",
        headers=headers,
        json={"recovery_proof": proof, "new_password": "new-password-123"},
    )
    assert completed.status_code == 200
    assert "đăng nhập lại" in completed.json()["message"]
    assert (
        await client.post("/v1/auth/login", json={"email": email, "password": "password-123"})
    ).status_code == 401
    assert (
        await client.post("/v1/auth/login", json={"email": email, "password": "new-password-123"})
    ).status_code == 200
    assert (
        await client.post("/v1/auth/refresh", headers={"Cookie": f"docite_refresh={first_refresh}"})
    ).status_code == 401

    tokens = (
        await db_session.scalars(select(RefreshToken).where(RefreshToken.user_id == user_id))
    ).all()
    assert tokens
    assert all(token.revoked_at is not None for token in tokens)

    reused = await client.post(
        "/v1/auth/change-password/complete",
        headers=headers,
        json={"recovery_proof": proof, "new_password": "another-password"},
    )
    assert reused.status_code == 400


@pytest.mark.integration
@pytest.mark.asyncio
async def test_change_password_rejects_wrong_otp_after_attempt_limit(
    client: httpx.AsyncClient,
) -> None:
    email = f"password-otp-invalid-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Password OTP invalid", "email": email, "password": "password-123"},
    )
    token = registered.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    with patch("app.api.v1.auth.send_password_reset_email"):
        requested = await client.post(
            "/v1/auth/change-password",
            headers=headers,
            json={
                "current_password": "password-123",
                "new_password": "new-password-123",
                "confirm_password": "new-password-123",
            },
        )
    assert requested.status_code == 200

    for _ in range(5):
        wrong = await client.post(
            "/v1/auth/change-password/verify", headers=headers, json={"otp": "000000"}
        )
        assert wrong.status_code == 400

    exhausted = await client.post(
        "/v1/auth/change-password/verify", headers=headers, json={"otp": "123456"}
    )
    assert exhausted.status_code == 400


@pytest.mark.integration
@pytest.mark.asyncio
async def test_change_password_proof_is_bound_to_authenticated_user(
    client: httpx.AsyncClient,
) -> None:
    first_email = f"password-otp-owner-{uuid.uuid4()}@example.test"
    second_email = f"password-otp-other-{uuid.uuid4()}@example.test"
    first = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Password OTP owner",
            "email": first_email,
            "password": "password-123",
        },
    )
    second = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Password OTP other",
            "email": second_email,
            "password": "password-123",
        },
    )
    first_headers = {"Authorization": f"Bearer {first.json()['access_token']}"}
    second_headers = {"Authorization": f"Bearer {second.json()['access_token']}"}

    with patch("app.api.v1.auth.send_password_reset_email"):
        await client.post(
            "/v1/auth/change-password",
            headers=first_headers,
            json={
                "current_password": "password-123",
                "new_password": "owner-new-password",
                "confirm_password": "owner-new-password",
            },
        )
    verified = await client.post(
        "/v1/auth/change-password/verify", headers=first_headers, json={"otp": "123456"}
    )
    assert verified.status_code == 200

    cross_user = await client.post(
        "/v1/auth/change-password/complete",
        headers=second_headers,
        json={
            "recovery_proof": verified.json()["recovery_proof"],
            "new_password": "attacker-password",
        },
    )
    assert cross_user.status_code == 400


@pytest.mark.integration
@pytest.mark.asyncio
async def test_change_password_revokes_all_refresh_tokens(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"password-revoke-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Password revoke", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    user_id = uuid.UUID(registered.json()["user"]["id"])
    first_refresh = _cookie_value(registered)

    login = await client.post("/v1/auth/login", json={"email": email, "password": "password-123"})
    assert login.status_code == 200
    second_refresh = _cookie_value(login)
    assert first_refresh != second_refresh

    changed = await client.post(
        "/v1/auth/change-password",
        headers={"Authorization": f"Bearer {registered.json()['access_token']}"},
        json={
            "current_password": "password-123",
            "new_password": "new-password-123",
            "confirm_password": "new-password-123",
        },
    )
    assert changed.status_code == 200
    verified = await client.post(
        "/v1/auth/change-password/verify",
        headers={"Authorization": f"Bearer {registered.json()['access_token']}"},
        json={"otp": "123456"},
    )
    assert verified.status_code == 200
    completed = await client.post(
        "/v1/auth/change-password/complete",
        headers={"Authorization": f"Bearer {registered.json()['access_token']}"},
        json={
            "recovery_proof": verified.json()["recovery_proof"],
            "new_password": "new-password-123",
        },
    )
    assert completed.status_code == 200
    assert "đăng nhập lại" in completed.json()["message"]

    tokens = (
        await db_session.scalars(select(RefreshToken).where(RefreshToken.user_id == user_id))
    ).all()
    assert tokens
    assert all(token.revoked_at is not None for token in tokens)

    for refresh_cookie in (first_refresh, second_refresh):
        rejected = await client.post(
            "/v1/auth/refresh",
            headers={"Cookie": f"docite_refresh={refresh_cookie}"},
        )
        assert rejected.status_code == 401

    old_login = await client.post(
        "/v1/auth/login", json={"email": email, "password": "password-123"}
    )
    new_login = await client.post(
        "/v1/auth/login", json={"email": email, "password": "new-password-123"}
    )
    assert old_login.status_code == 401
    assert new_login.status_code == 200


@pytest.mark.integration
@pytest.mark.asyncio
async def test_logout_returns_204_and_revokes_refresh(
    client: httpx.AsyncClient,
) -> None:
    email = f"logout-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Logout test", "email": email, "password": "password-123"},
    )
    refresh_cookie = _cookie_value(registered)

    logout = await client.post(
        "/v1/auth/logout", headers={"Cookie": f"docite_refresh={refresh_cookie}"}
    )

    assert logout.status_code == 204
    assert "docite_refresh=" in logout.headers["set-cookie"]
    rejected = await client.post(
        "/v1/auth/refresh", headers={"Cookie": f"docite_refresh={refresh_cookie}"}
    )
    assert rejected.status_code == 401


@pytest.mark.integration
@pytest.mark.asyncio
async def test_documents_reject_token_for_missing_tenant(client: httpx.AsyncClient) -> None:
    token = create_access_token(
        subject=str(uuid.uuid4()), tenant_id=str(uuid.uuid4()), role="admin"
    )

    response = await client.get("/v1/documents", headers={"Authorization": f"Bearer {token}"})

    # A validly signed token whose user no longer exists is not an authenticated caller.
    assert response.status_code == 401


@pytest.mark.integration
@pytest.mark.asyncio
async def test_register_with_invite_claims_invite_and_assigns_role(
    client: httpx.AsyncClient,
) -> None:
    admin_email = f"invite-admin-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Invite test", "email": admin_email, "password": "password-123"},
    )
    assert registered.status_code == 201
    token = registered.json()["access_token"]
    invite = await client.post(
        "/v1/members/invites",
        headers={"Authorization": f"Bearer {token}"},
        json={"role": "member"},
    )
    assert invite.status_code == 201
    code = invite.json()["code"]

    member = await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": code,
            "email": f"invite-member-{uuid.uuid4()}@example.test",
            "password": "password-123",
        },
    )
    assert member.status_code == 201
    assert member.json()["user"]["role"] == "member"

    reused = await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": code,
            "email": f"invite-reused-{uuid.uuid4()}@example.test",
            "password": "password-123",
        },
    )
    # Member codes are reusable until expiry; admin codes admit exactly one person.
    assert reused.status_code == 201
    assert reused.json()["user"]["role"] == "member"

    admin_invite = await client.post(
        "/v1/members/invites",
        headers={"Authorization": f"Bearer {token}"},
        json={"role": "admin"},
    )
    assert admin_invite.status_code == 201
    admin_code = admin_invite.json()["code"]
    for expected in (201, 400):
        joined = await client.post(
            "/v1/auth/register-with-invite",
            json={
                "invite_code": admin_code,
                "email": f"invite-admin-join-{uuid.uuid4()}@example.test",
                "password": "password-123",
            },
        )
        assert joined.status_code == expected


@pytest.mark.integration
@pytest.mark.asyncio
async def test_login_rejects_deactivated_user(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"inactive-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Inactive test", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    user_id = registered.json()["user"]["id"]
    await db_session.execute(
        update(User).where(User.id == uuid.UUID(user_id)).values(is_active=False)
    )
    await db_session.commit()

    login = await client.post("/v1/auth/login", json={"email": email, "password": "password-123"})
    assert login.status_code == 401
    assert login.json()["detail"] == "Email hoặc mật khẩu không đúng."


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_uses_demo_otp_in_development(
    client: httpx.AsyncClient,
) -> None:
    email = f"reset-demo-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset demo", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    captured: dict[str, str] = {}

    def capture(_: str, otp: str) -> None:
        captured["otp"] = otp

    with (
        patch.object(settings, "app_env", "development"),
        patch("app.api.v1.auth.send_password_reset_email", side_effect=capture),
    ):
        response = await client.post("/v1/auth/forgot-password", json={"email": email})

    assert response.status_code == 200
    assert captured["otp"] == "123456"


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_uses_random_otp_outside_development(
    client: httpx.AsyncClient,
) -> None:
    email = f"reset-production-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset production", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    captured: dict[str, str] = {}

    def capture(_: str, otp: str) -> None:
        captured["otp"] = otp

    with (
        patch.object(settings, "app_env", "production"),
        patch("app.api.v1.auth.secrets.randbelow", return_value=42),
        patch("app.api.v1.auth.send_password_reset_email", side_effect=capture),
    ):
        response = await client.post("/v1/auth/forgot-password", json={"email": email})

    assert response.status_code == 200
    assert captured["otp"] == "000042"


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_uses_generic_response(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"reset-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset test", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201

    captured: dict[str, str] = {}

    def capture(recipient: str, otp: str) -> None:
        captured["recipient"] = recipient
        captured["otp"] = otp

    with patch("app.api.v1.auth.send_password_reset_email", side_effect=capture):
        known = await client.post("/v1/auth/forgot-password", json={"email": email})
        unknown = await client.post(
            "/v1/auth/forgot-password", json={"email": f"missing-{uuid.uuid4()}@example.test"}
        )

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert captured["recipient"] == email
    assert len(captured["otp"]) == 6
    assert captured["otp"].isdigit()

    user_id = uuid.UUID(registered.json()["user"]["id"])
    reset_row = await db_session.scalar(
        select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
    )
    assert reset_row is not None
    assert reset_row.otp_hash == hashlib.sha256(captured["otp"].encode()).hexdigest()
    assert captured["otp"] not in reset_row.otp_hash


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_cooldown_and_resend_invalidate_previous_otp(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"reset-cooldown-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset cooldown", "email": email, "password": "password-123"},
    )
    user_id = uuid.UUID(registered.json()["user"]["id"])
    captured: list[str] = []

    def capture(_: str, otp: str) -> None:
        captured.append(otp)

    with (
        patch.object(settings, "app_env", "production"),
        patch("app.api.v1.auth.send_password_reset_email", side_effect=capture),
        patch("app.api.v1.auth.secrets.randbelow", side_effect=[111111, 222222]),
    ):
        first = await client.post("/v1/auth/forgot-password", json={"email": email})
        second = await client.post("/v1/auth/forgot-password", json={"email": email})
        assert first.status_code == second.status_code == 200
        assert captured == ["111111"]

        await db_session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user_id)
            .values(created_at=datetime.now(UTC) - timedelta(seconds=61))
        )
        await db_session.commit()

        third = await client.post("/v1/auth/forgot-password", json={"email": email})
        assert third.status_code == 200
        assert captured == ["111111", "222222"]

    old_code = await client.post(
        "/v1/auth/forgot-password/verify", json={"email": email, "otp": "111111"}
    )
    assert old_code.status_code == 400
    new_code = await client.post(
        "/v1/auth/forgot-password/verify", json={"email": email, "otp": "222222"}
    )
    assert new_code.status_code == 200


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_hides_smtp_failure_and_account_existence(
    client: httpx.AsyncClient,
) -> None:
    email = f"reset-smtp-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset SMTP", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201

    with patch(
        "app.api.v1.auth.send_password_reset_email",
        side_effect=RuntimeError("SMTP unavailable"),
    ):
        known = await client.post("/v1/auth/forgot-password", json={"email": email})
        unknown = await client.post(
            "/v1/auth/forgot-password", json={"email": f"missing-{uuid.uuid4()}@example.test"}
        )

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()


@pytest.mark.integration
@pytest.mark.asyncio
async def test_reset_password_consumes_otp_proof_and_revokes_refresh(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"reset-success-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset success", "email": email, "password": "old-password"},
    )
    old_refresh = _cookie_value(registered)
    captured: dict[str, str] = {}

    def capture(_: str, otp: str) -> None:
        captured["otp"] = otp

    with patch("app.api.v1.auth.send_password_reset_email", side_effect=capture):
        requested = await client.post("/v1/auth/forgot-password", json={"email": email})
    assert requested.status_code == 200

    verified = await client.post(
        "/v1/auth/forgot-password/verify",
        json={"email": email, "otp": captured["otp"]},
    )
    assert verified.status_code == 200
    proof = verified.json()["recovery_proof"]

    reset = await client.post(
        "/v1/auth/reset-password", json={"recovery_proof": proof, "password": "new-password"}
    )
    assert reset.status_code == 200
    assert reset.json() == {"message": "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại."}

    reused = await client.post(
        "/v1/auth/reset-password", json={"recovery_proof": proof, "password": "another-password"}
    )
    assert reused.status_code == 400
    old_refresh_result = await client.post(
        "/v1/auth/refresh", headers={"Cookie": f"docite_refresh={old_refresh}"}
    )
    assert old_refresh_result.status_code == 401
    assert (
        await client.post("/v1/auth/login", json={"email": email, "password": "old-password"})
    ).status_code == 401
    assert (
        await client.post("/v1/auth/login", json={"email": email, "password": "new-password"})
    ).status_code == 200

    user_id = uuid.UUID(registered.json()["user"]["id"])
    reset_row = await db_session.scalar(
        select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
    )
    assert reset_row is not None
    assert reset_row.recovery_proof_used_at is not None
    assert reset_row.recovery_proof_hash != proof


@pytest.mark.integration
@pytest.mark.asyncio
async def test_forgot_password_rejects_wrong_otp_after_five_attempts(
    client: httpx.AsyncClient,
) -> None:
    email = f"reset-attempts-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset attempts", "email": email, "password": "password-123"},
    )
    assert registered.status_code == 201
    with patch("app.api.v1.auth.send_password_reset_email"):
        await client.post("/v1/auth/forgot-password", json={"email": email})

    for _ in range(5):
        response = await client.post(
            "/v1/auth/forgot-password/verify", json={"email": email, "otp": "000000"}
        )
        assert response.status_code == 400

    response = await client.post(
        "/v1/auth/forgot-password/verify", json={"email": email, "otp": "000000"}
    )
    assert response.status_code == 400


@pytest.mark.integration
@pytest.mark.asyncio
async def test_reset_password_rejects_expired_otp(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    email = f"reset-expired-{uuid.uuid4()}@example.test"
    registered = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Reset expired", "email": email, "password": "password-123"},
    )
    user_id = uuid.UUID(registered.json()["user"]["id"])
    raw_otp = "123456"
    db_session.add(
        PasswordResetToken(
            user_id=user_id,
            otp_hash=hashlib.sha256(raw_otp.encode()).hexdigest(),
            expires_at=datetime.now(UTC) - timedelta(minutes=1),
        )
    )
    await db_session.commit()

    response = await client.post(
        "/v1/auth/forgot-password/verify", json={"email": email, "otp": raw_otp}
    )
    assert response.status_code == 400
