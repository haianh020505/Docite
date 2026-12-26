"""Re-score a saved eval run at several no-source thresholds, without re-running retrieval.

Usage (from evals/):
  python tools/threshold_sweep.py --label X [--from -8] [--to 2] [--step 0.1]

Run the label with --threshold -100 first, so its records keep every retrieved hit.
Held-out questions are left out: a threshold tuned on them could not be checked on them.
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from docite_ai.retrieval.rerank import may_refuse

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
    """Per threshold, refuse the questions that retrieve() would refuse, and summarize."""
    rows = []
    for threshold in thresholds:
        results = [
            QuestionResult(
                questions[r["id"]],
                tuple(map(_hit, r["hits"]))
                if any(hit[-1] >= threshold for hit in r["hits"])
                or not may_refuse(questions[r["id"]].text)
                else (),
                r.get("latency_ms", 0.0),
                r.get("leaked", 0),
            )
            for r in records
            if questions[r["id"]].split == "tune"
        ]
        summary = summarize(results)
        rows.append({"threshold": threshold, **{k: summary[k] for k in KEYS}})
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--label", required=True)
    parser.add_argument("--from", dest="start", type=float, default=-8)
    parser.add_argument("--to", dest="stop", type=float, default=2)
    parser.add_argument("--step", type=float, default=0.1)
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
