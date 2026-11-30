"""Re-ingest every ready document whose chunks come from an older chunker or embedder.

Stop the API first: the local Chroma PersistentClient is not safe for two writers.
Run from apps/api/ so the Chroma and upload paths match the API's.

Usage: python scripts/reingest_all.py [--dry-run] [--tenant-id UUID]
Exit code 1 if any selected document failed (it stays ready and is retried next run).
"""

import argparse
import asyncio
import logging
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.workers.ingest_document import reingest_outdated  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="only count outdated documents")
    parser.add_argument("--tenant-id", type=uuid.UUID, help="limit to one tenant")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    selected, succeeded = asyncio.run(reingest_outdated(args.dry_run, args.tenant_id))
    if args.dry_run:
        print(f"{selected} outdated document(s) would be re-ingested")
        return
    print(f"re-ingested {succeeded}/{selected} document(s)")
    sys.exit(0 if succeeded == selected else 1)


if __name__ == "__main__":
    main()
