"""Print the shares that document-type detection compares with its thresholds.

Usage (from evals/): python tools/type_shares.py [document_id ...]   (default: every built PDF)
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from docite_ai.chunking.general import markdown_pages
from docite_ai.chunking.tables import table_runs
from docite_ai.chunking.text import STEP_LINE, read_pages

from dataset import pdf_path


def main() -> None:
    ids = sys.argv[1:] or sorted(p.stem for p in pdf_path("x").parent.glob("*.pdf"))
    print("document  pages  table pages  step lines  step pages")
    for document_id in ids:
        data = pdf_path(document_id).read_bytes()
        steps = [len(STEP_LINE.findall(page.text)) for page in read_pages(data)]
        tables = [bool(table_runs(markdown)) for _, markdown in markdown_pages(data)]
        print(
            f"{document_id:8}  {len(steps):5}  {sum(tables) / len(tables):11.0%}"
            f"  {sum(steps):10}  {sum(n > 0 for n in steps) / len(steps):10.0%}",
            flush=True,
        )


if __name__ == "__main__":
    main()
