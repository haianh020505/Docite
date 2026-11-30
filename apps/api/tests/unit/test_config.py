"""Smoke tests for runtime settings validation."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_production_rejects_default_secret() -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY must be changed"):
        Settings(app_env="production", secret_key="CHANGE_ME")


def test_local_development_allows_vite_loopback_origins() -> None:
    settings = Settings(_env_file=None)

    assert settings.allowed_origins == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


    with pytest.raises(ValidationError, match=r"must not contain '\*'"):
        Settings(allowed_origins=["*"])


def test_token_lifetimes_must_be_positive() -> None:
    with pytest.raises(ValidationError, match="Token lifetimes must be positive"):
        Settings(access_token_minutes=0)


def test_password_reset_settings_have_safe_defaults() -> None:
    settings = Settings()

    assert settings.password_reset_otp_minutes == 10
    assert settings.password_reset_resend_cooldown_seconds == 60
    assert settings.password_reset_max_attempts == 5
    assert settings.smtp_host == ""
    assert settings.smtp_password == ""


def test_password_reset_token_model_is_registered() -> None:
    from app.db.base import Base, import_models

    import_models()

    assert "password_reset_tokens" in Base.metadata.tables
