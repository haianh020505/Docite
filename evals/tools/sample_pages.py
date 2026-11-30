"""Sample pages of a corpus document for question writing, or grep a tenant's pages.

Usage (from evals/):
  python tools/sample_pages.py <document_id> --n 12 --seed 0
  python tools/sample_pages.py <document_id> --grep TERM

Samples go to .work/samples/<document_id>.txt. --grep searches every document of the
document's tenant, case-insensitive after NFC normalization, and prints matching pages.
"""

import argparse
import random
import sys
import unicodedata
from pathlib import Path

import fitz

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dataset import ROOT, load_manifest, pdf_path


def _norm(text: str) -> str:
    return unicodedata.normalize("NFC", text).casefold()


def _pages(document_id: str) -> list[tuple[int, str]]:
    with fitz.open(pdf_path(document_id)) as document:
        return [(i, page.get_text("text")) for i, page in enumerate(document, start=1)]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("document_id")
    parser.add_argument("--n", type=int, default=12)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--grep")
    args = parser.parse_args()

    if args.grep:
        manifest = load_manifest(ROOT / "datasets" / "manifest.json")
        tenant = next(
            t
            for t in manifest["tenants"]
            if any(d["document_id"] == args.document_id for d in t["documents"])
        )
        term = _norm(args.grep)
        for document in tenant["documents"]:
            for number, text in _pages(document["document_id"]):
                if term in _norm(text):
                    print(f"{document['document_id']} p{number}")
        return

    pages = [(n, t) for n, t in _pages(args.document_id) if t.strip()]
    chosen = sorted(random.Random(args.seed).sample(pages, min(args.n, len(pages))))
    out = ROOT / ".work" / "samples" / f"{args.document_id}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "".join(f"\n===== {args.document_id} page {n} =====\n{t}" for n, t in chosen),
        encoding="utf-8",
    )
    print(out)


if __name__ == "__main__":
    main()
