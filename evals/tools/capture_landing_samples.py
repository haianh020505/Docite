"""Record the three sample questions of the landing page with the real pipeline.

Usage (from evals/): python tools/capture_landing_samples.py

Ingests three public documents as one tenant into a temporary index, asks the questions (3 Groq
calls) and writes apps/web/src/content/landingSamples.ts. Writes nothing and exits with an error
when an answer is not what the page needs. GROQ_* come from the environment or apps/api/.env.
"""

import asyncio
import json
import os
import re
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dataset import ROOT, load_manifest, pdf_path

REPO = ROOT.parent
OUTPUT = REPO / "apps" / "web" / "src" / "content" / "landingSamples.ts"
TENANT = "landing"
DOCUMENTS = ["t1-d1", "t5-d1", "t6-d2"]
# The book of the pile that holds the source; None: nothing in the documents answers it.
QUESTIONS = [
    ("law", "Theo Luật Doanh nghiệp 2020, tài sản góp vốn gồm những loại nào?"),
    ("report", "Năm 2025 toàn tỉnh có bao nhiêu giường bệnh?"),
    (None, "Giá phân urê trên thị trường năm 2016 là bao nhiêu?"),
]
COLUMNS = (
    0,
    2,
    3,
    5,
)  # name, 2024, plan, 2025: what fits on the page of the landing page


def _cells(line: str) -> list[str]:
    return line.strip()[1:-1].split("|")


def _plain(cell: str) -> str:
    return cell.replace("_-", " -").replace("_", "").strip()


def clean(text: str) -> str:
    """Join the lines the PDF wrapped and keep COLUMNS of a table."""
    text = re.sub(r"[ \t]*\n(?!\s*(?:Điều \d|\d+\. |\|))", " ", text)
    lines, header = [], True
    for line in text.splitlines():
        if not line.startswith("|"):
            lines.append(_plain(line))
            continue
        cells = _cells(line)
        picked = [
            _plain(cells[i].split("(")[0] if header else cells[i]) for i in COLUMNS
        ]
        lines.append(f"| {' | '.join(picked)} |")
        if header:
            lines.append("|---" * len(COLUMNS) + "|")
            header = False
    return "\n".join(lines)


def to_sample(book: str | None, question: str, answer, chunks: dict[str, list]) -> dict:
    """Turn an answer into a LandingSample, or stop when the page could not show it."""
    if answer.has_source != (book is not None) or len(answer.citations) != (
        book is not None
    ):
        sys.exit(
            f"nothing written: {len(answer.citations)} sources for {question!r}: {answer.text}"
        )
    # The model writes narrow no-break spaces, which web fonts draw so thin that words touch.
    text = answer.text.replace("**", "").replace("\u202f", "\u00a0")
    sample = {"question": question, "answer": text, "source": None}
    if book is None:
        return sample
    cited = answer.citations[0]
    heading = [p for p in cited.section_path.split(" › ") if not p.startswith("Điều")][
        -1
    ]
    passages = [cited.excerpt]
    before = next(
        (
            c
            for c in chunks[cited.document_id]
            if c.chunk_index == cited.chunk_index - 1
        ),
        None,
    )
    # A passage that is only the heading of the page would print it twice.
    if (
        before
        and before.page_number == cited.page_number
        and heading not in before.text
    ):
        passages.insert(0, before.text)
    sample["source"] = {
        "book": book,
        "filename": cited.filename,
        "page": cited.page_number,
        "heading": heading,
        "passages": [clean(p) for p in passages],
        "cited": len(passages) - 1,
    }
    if table := re.search(r"^\|.*\|$", cited.excerpt, re.MULTILINE):
        sample["source"]["note"] = (
            f"Trích {len(COLUMNS)} trên {len(_cells(table[0]))} cột."
        )
    return sample


async def capture() -> list[dict]:
    from docite_ai import pipeline

    manifest = load_manifest(ROOT / "datasets" / "manifest.json")
    filenames = {
        d["document_id"]: d["filename"]
        for t in manifest["tenants"]
        for d in t["documents"]
    }
    chunks = {}
    for document_id in DOCUMENTS:
        chunks[document_id], _, _ = await pipeline.ingest_document(
            document_id,
            TENANT,
            filenames[document_id],
            pdf_path(document_id).read_bytes(),
        )
    return [
        to_sample(
            book,
            question,
            await pipeline.answer_question(question, TENANT, DOCUMENTS),
            chunks,
        )
        for book, question in QUESTIONS
    ]


def main() -> None:
    from dotenv import dotenv_values

    for key, value in dotenv_values(REPO / "apps" / "api" / ".env").items():
        if key.startswith("GROQ_") and value:
            os.environ.setdefault(key, value)
    # Chroma keeps its files open until the process ends, so Windows cannot delete all of them.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory:
        os.environ["CHROMA_DIR"] = directory  # read when docite_ai is imported
        samples = asyncio.run(capture())
    OUTPUT.write_text(
        "// Generated by evals/tools/capture_landing_samples.py, do not edit.\n"
        'import type { LandingSample } from "@/lib/types";\n\n'
        f"export const LANDING_SAMPLES: LandingSample[] = {json.dumps(samples, ensure_ascii=False, indent=2)};\n",
        encoding="utf-8",
    )
    print(f"wrote {OUTPUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
