"""Add direct tenant foreign keys to every tenant-owned child table.

Revision ID: 20261030_0002
Revises: 20261030_0001
Create Date: 2026-10-30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261030_0002"
down_revision: str | None = "20261030_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_foreign_key(
        "fk_chunks_tenant",
        "chunks",
        "tenants",
        ["tenant_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_chat_sessions_tenant",
        "chat_sessions",
        "tenants",
        ["tenant_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_messages_tenant",
        "messages",
        "tenants",
        ["tenant_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("fk_messages_tenant", "messages", type_="foreignkey")
    op.drop_constraint("fk_chat_sessions_tenant", "chat_sessions", type_="foreignkey")
    op.drop_constraint("fk_chunks_tenant", "chunks", type_="foreignkey")
