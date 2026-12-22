"""Accept the report document type."""

from collections.abc import Sequence

from alembic import op

revision: str = "20261221_0011"
down_revision: str | None = "20261130_0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _replace_checks(values: str) -> None:
    for column in ("doc_type", "chunk_method"):
        op.drop_constraint(f"ck_documents_{column}", "documents", type_="check")
        op.create_check_constraint(f"ck_documents_{column}", "documents", f"{column} IN ({values})")


def upgrade() -> None:
    _replace_checks("'legal', 'report', 'slides', 'general'")


def downgrade() -> None:
    # NULL means "detect automatically" in doc_type and "applied type unknown" in chunk_method.
    op.execute("UPDATE documents SET doc_type = NULL WHERE doc_type = 'report'")
    op.execute("UPDATE documents SET chunk_method = NULL WHERE chunk_method = 'report'")
    _replace_checks("'legal', 'slides', 'general'")
