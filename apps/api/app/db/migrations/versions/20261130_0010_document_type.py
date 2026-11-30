"""Store the document type override, the applied chunking type and chunk section paths."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261130_0010"
down_revision: str | None = "20261121_0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # All nullable: existing rows mean "detect automatically" and "applied type unknown".
    op.add_column("documents", sa.Column("doc_type", sa.String(length=16), nullable=True))
    op.add_column("documents", sa.Column("chunk_method", sa.String(length=16), nullable=True))
    op.add_column("chunks", sa.Column("section_path", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_documents_doc_type", "documents", "doc_type IN ('legal', 'slides', 'general')"
    )
    op.create_check_constraint(
        "ck_documents_chunk_method", "documents", "chunk_method IN ('legal', 'slides', 'general')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_documents_chunk_method", "documents", type_="check")
    op.drop_constraint("ck_documents_doc_type", "documents", type_="check")
    op.drop_column("chunks", "section_path")
    op.drop_column("documents", "chunk_method")
    op.drop_column("documents", "doc_type")
