"""Smoke tests for the Week 1 security primitives."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


@pytest.fixture(autouse=True)
def use_test_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.core.security.settings.secret_key",
        "test-secret-key-with-at-least-32-bytes-long",
    )


def test_password_hash_is_argon2_and_verifies() -> None:
    password = "correct horse battery staple"
    password_hash = hash_password(password)

    assert password_hash != password
    assert password_hash.startswith("$argon2")
    assert verify_password(password, password_hash)
    assert not verify_password("wrong password", password_hash)


def test_access_token_contains_required_claims() -> None:
    issued_at = datetime.now(UTC)
    token = create_access_token(
        subject="user-1",
        tenant_id="tenant-1",
        role="admin",
        now=issued_at,
        expires_delta=timedelta(minutes=15),
    )

    claims = decode_access_token(token)

    assert claims["sub"] == "user-1"
    assert claims["tenant_id"] == "tenant-1"
    assert claims["role"] == "admin"
    assert claims["iat"] == int(issued_at.timestamp())
    assert claims["exp"] == int((issued_at + timedelta(minutes=15)).timestamp())


def test_expired_access_token_is_rejected() -> None:
    token = create_access_token(
        subject="user-1",
        tenant_id="tenant-1",
        role="member",
        now=datetime.now(UTC),
        expires_delta=timedelta(seconds=-1),
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_access_token_requires_locked_claims() -> None:
    test_secret = "test-secret-key-with-at-least-32-bytes-long"
    token = jwt.encode(
        {"sub": "user-1", "tenant_id": "tenant-1", "role": "admin"},
        test_secret,
        algorithm="HS256",
    )

    with pytest.raises(jwt.MissingRequiredClaimError):
        decode_access_token(token)
