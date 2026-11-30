"""Tenant model and quota counters."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Tenant(Base):
    __tablename__ = "tenants"
    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_tenants_name_not_blank"),
        CheckConstraint(
            "storage_quota_bytes > 0 AND max_documents > 0",
            name="ck_tenants_quota_positive",
        ),
        CheckConstraint(
            "storage_used_bytes >= 0 AND storage_used_bytes <= storage_quota_bytes",
            name="ck_tenants_storage_in_range",
        ),
        CheckConstraint(
            "document_count >= 0 AND document_count <= max_documents",
            name="ck_tenants_document_count_in_range",
        ),
        Index("ix_tenants_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_quota_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        default=209_715_200,
        server_default="209715200",
    )
    storage_used_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        default=0,
        server_default="0",
    )
    max_documents: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=20,
        server_default="20",
    )
    document_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


# Backwards-compatible import name while the codebase migrates to tenant terminology.
Organization = Tenant
