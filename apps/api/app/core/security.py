"""Application security primitives.

This module contains provider-independent primitives only. Authentication flows
and database-backed token rotation belong to the auth service in later weeks.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from cryptography.fernet import Fernet, InvalidToken
from pwdlib import PasswordHash

from app.core.config import settings

_password_hash = PasswordHash.recommended()


def encrypt_invite_code(code: str) -> str:
    """Keep recoverable invite secrets separate from password/JWT credentials."""
    if not settings.invite_encryption_key:
        raise ValueError("Invite encryption is not configured")
    return Fernet(settings.invite_encryption_key.encode()).encrypt(code.encode()).decode()


def decrypt_invite_code(ciphertext: str) -> str:
    if not settings.invite_encryption_key:
        raise ValueError("Invite encryption is not configured")
    try:
        return Fernet(settings.invite_encryption_key.encode()).decrypt(ciphertext.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("Invite code cannot be decrypted") from exc


def hash_password(password: str) -> str:
    """Return an Argon2 password hash; plaintext never leaves this function."""
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a password against a stored Argon2 hash."""
    return _password_hash.verify(password, password_hash)


def create_access_token(
    *,
    subject: str,
    tenant_id: str,
    role: str,
    expires_delta: timedelta | None = None,
    now: datetime | None = None,
) -> str:
    """Create a signed access JWT with the locked tenant claims."""
    issued_at = now or datetime.now(UTC)
    lifetime = expires_delta or timedelta(minutes=settings.access_token_minutes)
    payload: dict[str, Any] = {
        "sub": subject,
        "tenant_id": tenant_id,
        "role": role,
        "iat": issued_at,
        "exp": issued_at + lifetime,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate an access JWT using the configured algorithm."""
    return jwt.decode(
        token,
        settings.secret_key,
        algorithms=[settings.jwt_algorithm],
        options={"require": ["sub", "tenant_id", "role", "iat", "exp"]},
    )
