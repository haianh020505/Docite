"""Convert password reset links into OTP recovery records."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261031_0004"
down_revision: str | None = "20261031_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "password_reset_tokens",
        "token_hash",
        new_column_name="otp_hash",
        existing_type=sa.String(length=64),
    )
    op.add_column(
        "password_reset_tokens",
        sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "password_reset_tokens",
        sa.Column("recovery_proof_hash", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "password_reset_tokens",
        sa.Column("recovery_proof_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "password_reset_tokens",
        sa.Column("recovery_proof_used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_unique_constraint(
        "uq_password_reset_tokens_recovery_proof_hash",
        "password_reset_tokens",
        ["recovery_proof_hash"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_password_reset_tokens_recovery_proof_hash",
        "password_reset_tokens",
        type_="unique",
    )
    op.drop_column("password_reset_tokens", "recovery_proof_used_at")
    op.drop_column("password_reset_tokens", "recovery_proof_expires_at")
    op.drop_column("password_reset_tokens", "recovery_proof_hash")
    op.drop_column("password_reset_tokens", "failed_attempts")
    op.alter_column(
        "password_reset_tokens",
        "otp_hash",
        new_column_name="token_hash",
        existing_type=sa.String(length=64),
    )
