"""SQLAlchemy declarative base and model registration."""

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


# Import models after Base exists so Alembic discovers every table.
def import_models() -> None:
    from app.models import (  # noqa: F401
        ChatSession,
        Chunk,
        Document,
        Invite,
        Message,
        PasswordResetToken,
        RefreshToken,
        Tenant,
        User,
    )
