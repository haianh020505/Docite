"""Add recoverable codes and usage counts without expanding old invitations."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261103_0008"
down_revision: str | None = "20261102_0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("invites", sa.Column("code_ciphertext", sa.Text(), nullable=True))
    op.add_column(
        "invites", sa.Column("is_reusable", sa.Boolean(), server_default="false", nullable=False)
    )
    op.add_column(
        "invites", sa.Column("use_count", sa.Integer(), server_default="0", nullable=False)
    )
    op.execute("UPDATE invites SET use_count = 1 WHERE used_at IS NOT NULL OR status = 'used'")
    op.create_check_constraint("ck_invites_use_count", "invites", "use_count >= 0")
    op.create_check_constraint(
        "ck_invites_reusable_role", "invites", "NOT is_reusable OR role = 'member'"
    )


def downgrade() -> None:
    # Old code treats every invitation as single-use; don't revive already claimed codes.
    op.execute("UPDATE invites SET status = 'used' WHERE status = 'active' AND use_count > 0")
    op.drop_constraint("ck_invites_reusable_role", "invites", type_="check")
    op.drop_constraint("ck_invites_use_count", "invites", type_="check")
    op.drop_column("invites", "use_count")
    op.drop_column("invites", "is_reusable")
    op.drop_column("invites", "code_ciphertext")
