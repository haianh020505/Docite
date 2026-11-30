"""Drop unique constraint on password reset OTP hash."""

from collections.abc import Sequence

from alembic import op

revision: str = "20261102_0007"
down_revision: str | None = "20261101_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        "password_reset_tokens_token_hash_key",
        "password_reset_tokens",
        type_="unique",
    )


def downgrade() -> None:
    op.create_unique_constraint(
        "password_reset_tokens_token_hash_key",
        "password_reset_tokens",
        ["otp_hash"],
    )

