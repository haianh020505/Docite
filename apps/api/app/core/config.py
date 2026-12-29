"""Application settings loaded from environment variables."""

import secrets
from pathlib import Path
from typing import Literal

from cryptography.fernet import Fernet
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    secret_key: str = secrets.token_urlsafe(32)
    invite_encryption_key: str = ""
    database_url: str = "postgresql+asyncpg://docite:docite@localhost:5432/docite"
    allowed_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    upload_dir: Path = Path("./storage/uploads")
    chroma_dir: Path = Path("./storage/chroma")
    sql_echo: bool = False
    jwt_algorithm: Literal["HS256"] = "HS256"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    frontend_url: str = "http://localhost:5173"
    password_reset_otp_minutes: int = 10
    password_reset_resend_cooldown_seconds: int = 60
    password_reset_max_attempts: int = 5
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_sender: str = ""

    @model_validator(mode="after")
    def validate_runtime_settings(self) -> "Settings":
        if self.invite_encryption_key:
            try:
                Fernet(self.invite_encryption_key.encode())
            except (ValueError, TypeError) as exc:
                raise ValueError("INVITE_ENCRYPTION_KEY must be a Fernet key") from exc
        # .env.example is public, so its value would let anyone sign tokens for any tenant.
        weak_secret = self.secret_key.startswith("CHANGE_ME") or len(self.secret_key) < 32
        if self.app_env.lower() in {"production", "prod"} and weak_secret:
            raise ValueError("SECRET_KEY must be changed outside development")
        if "*" in self.allowed_origins:
            raise ValueError("ALLOWED_ORIGINS must not contain '*' when credentials are enabled")
        if self.access_token_minutes <= 0 or self.refresh_token_days <= 0:
            raise ValueError("Token lifetimes must be positive")
        if (
            self.password_reset_otp_minutes <= 0
            or self.password_reset_resend_cooldown_seconds <= 0
            or self.password_reset_max_attempts <= 0
        ):
            raise ValueError("Password reset settings must be positive")
        return self


settings = Settings()
