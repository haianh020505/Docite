"""Smoke tests for runtime settings validation."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings

EXAMPLE_SECRET = next(
    line.removeprefix("SECRET_KEY=")
    for line in (Path(__file__).parents[2] / ".env.example").read_text("utf-8").splitlines()
    if line.startswith("SECRET_KEY=")
)


@pytest.mark.parametrize("secret", ["CHANGE_ME", EXAMPLE_SECRET, "", "x" * 31])
def test_production_rejects_a_weak_secret(secret) -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY must be changed"):
        Settings(app_env="production", secret_key=secret)


def test_production_accepts_a_generated_secret() -> None:
    assert Settings(app_env="production", secret_key="x" * 32).secret_key == "x" * 32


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


def test_env_file_reaches_the_ai_package(tmp_path) -> None:
    # The Groq client and docite_ai read the process environment, not Settings.
    (tmp_path / ".env").write_text(
        "GROQ_API_KEY=from-file\nCHROMA_DIR=./from-file\nGROQ_MODEL=from-file\n"
    )
    env = {k: v for k, v in os.environ.items() if k not in ("GROQ_API_KEY", "CHROMA_DIR")}
    env |= {"GROQ_MODEL": "from-process", "PYTHONPATH": str(Path(__file__).parents[2])}
    code = (
        "import os, app; from docite_ai.config import AI_CONFIG as c;"
        "print(os.environ['GROQ_API_KEY'], c.chroma_dir, c.generation_model)"
    )

    result = subprocess.run(
        [sys.executable, "-c", code], cwd=tmp_path, env=env, capture_output=True, text=True
    )

    # A variable set in the process wins over the file, as it does in Settings.
    assert result.stdout.split() == ["from-file", "from-file", "from-process"], result.stderr
