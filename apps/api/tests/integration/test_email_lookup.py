"""An account is found by its exact address: "_" and "%" are ordinary characters."""

import uuid

import pytest
from sqlalchemy import func, select

from app.core.config import settings
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User

from .test_auth import client, db_session  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]

PASSWORD = "password-123"


@pytest.fixture
async def account(client):  # noqa: F811
    """Register ann-x-<id>@example.test; return its part before the @ and the response."""
    name = f"ann-x-{uuid.uuid4().hex}"
    response = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Email test", "email": f"{name}@example.test", "password": PASSWORD},
    )
    assert response.status_code == 201
    return name, response.json()


def similar(name):
    """Addresses that differ from the account's, but would match it as a pattern."""
    return [
        f"{name.replace('ann-x', 'ann_x')}@example.test",
        f"{name.replace('ann-x', 'ann%')}@example.test",
    ]


async def reset_codes(session, email):
    return await session.scalar(
        select(func.count())
        .select_from(PasswordResetToken)
        .join(User, User.id == PasswordResetToken.user_id)
        .where(User.email == email)
    )


async def test_login_needs_the_exact_address(client, account):  # noqa: F811
    name, _ = account

    for email in similar(name):
        response = await client.post("/v1/auth/login", json={"email": email, "password": PASSWORD})
        assert response.status_code == 401, email
    # Upper case and spaces around the address are still accepted.
    response = await client.post(
        "/v1/auth/login",
        json={"email": f" {name.upper()}@Example.test ", "password": PASSWORD},
    )
    assert response.status_code == 200


async def test_similar_address_can_register_and_sign_in(client, account):  # noqa: F811
    name, _ = account
    email = similar(name)[0]

    created = await client.post(
        "/v1/auth/register",
        json={"tenant_name": "Email test", "email": email, "password": "other-password"},
    )
    assert created.status_code == 201
    signed_in = await client.post(
        "/v1/auth/login", json={"email": email, "password": "other-password"}
    )
    assert signed_in.json()["user"]["id"] == created.json()["user"]["id"]


async def test_similar_address_can_join_with_an_invite(client, account):  # noqa: F811
    name, body = account
    invite = await client.post(
        "/v1/members/invites",
        headers={"Authorization": f"Bearer {body['access_token']}"},
        json={"role": "member"},
    )
    join = {"invite_code": invite.json()["code"], "password": PASSWORD}

    joined = await client.post(
        "/v1/auth/register-with-invite", json={**join, "email": similar(name)[0]}
    )
    taken = await client.post(
        "/v1/auth/register-with-invite", json={**join, "email": f"{name.upper()}@example.test"}
    )

    assert (joined.status_code, taken.status_code) == (201, 409)


async def test_password_reset_needs_the_exact_address(
    client,  # noqa: F811
    db_session,  # noqa: F811
    account,
    monkeypatch,
):
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setattr(settings, "smtp_host", "")  # never send a real email
    name, _ = account
    exact = f"{name}@example.test"

    for email in similar(name):
        assert (
            await client.post("/v1/auth/forgot-password", json={"email": email})
        ).status_code == 200
    assert await reset_codes(db_session, exact) == 0

    await client.post("/v1/auth/forgot-password", json={"email": exact})
    assert await reset_codes(db_session, exact) == 1
    code = {"otp": "123456"}  # the fixed code of development mode
    for email in similar(name):
        response = await client.post(
            "/v1/auth/forgot-password/verify", json={**code, "email": email}
        )
        assert response.status_code == 400, email
    response = await client.post("/v1/auth/forgot-password/verify", json={**code, "email": exact})
    assert response.status_code == 200
