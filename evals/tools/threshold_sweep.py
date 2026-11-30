"""Re-score a saved eval run at several no-source thresholds, without re-running retrieval.

Usage (from evals/):
  python tools/threshold_sweep.py --label X [--from 0.5] [--to 0.95] [--step 0.01]

Run the label with --threshold 0 first, so its records keep every retrieved hit.
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dataset import ROOT, load_questions
from metrics.retrieval import Hit, Question, QuestionResult, summarize

KEYS = ("recall_at_5", "no_source_accuracy", "false_refusal_rate")


def _hit(record_hit: list) -> Hit:
    # Reports before chunker 2 store [document_id, page, score]: a chunk was one page.
    document_id, page, *page_end, _score = record_hit
    return Hit(document_id, page, page_end[0] if page_end else page)


def sweep(
    records: list[dict], questions: dict[str, Question], thresholds: list[float]
) -> list[dict]:
    """Per threshold, keep hits scoring >= threshold (as retrieve() does) and summarize."""
    rows = []
    for threshold in thresholds:
        results = [
            QuestionResult(
                questions[r["id"]],
                tuple(_hit(hit) for hit in r["hits"] if hit[-1] >= threshold),
                r.get("latency_ms", 0.0),
                r.get("leaked", 0),
            )
            for r in records
        ]
        summary = summarize(results)
        rows.append({"threshold": threshold, **{k: summary[k] for k in KEYS}})
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--label", required=True)
    parser.add_argument("--from", dest="start", type=float, default=0.5)
    parser.add_argument("--to", dest="stop", type=float, default=0.95)
    parser.add_argument("--step", type=float, default=0.01)
    args = parser.parse_args()

    report = json.loads(
        (ROOT / "reports" / f"{args.label}.json").read_text(encoding="utf-8")
    )
    questions = {q.id: q for q in load_questions(ROOT / "datasets" / "questions.jsonl")}
    count = round((args.stop - args.start) / args.step) + 1
    thresholds = [round(args.start + i * args.step, 4) for i in range(count)]
    print("| Threshold | Recall@5 | No-source accuracy | False refusal rate |")
    print("|---|---|---|---|")
    for row in sweep(report["records"], questions, thresholds):
        cells = [f"{row[k]:.3f}" for k in KEYS]
        print(f"| {row['threshold']:.2f} | " + " | ".join(cells) + " |")


if __name__ == "__main__":
    main()
