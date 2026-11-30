"""Record which chunker version produced a document's chunks and vectors."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261121_0009"
down_revision: str | None = "20261103_0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # NULL marks documents ingested before versioning; they are re-ingested as outdated.
    op.add_column("documents", sa.Column("chunker_version", sa.SmallInteger(), nullable=True))


def downgrade() -> None:
    op.drop_column("documents", "chunker_version")
