"""Offline eval runner: ingest the corpus into a throwaway Chroma, retrieve, score, report.

Usage (from evals/):
  python run_eval.py --label <label> [--reuse-index] [--limit N] [--with-generation]
                     [--threshold FLOAT] [--tenant TENANT_ID ...] [--kind KIND ...]
                     [--split SPLIT]
                     [--general-max-tokens N]
                     [--table-target-tokens N]
                     [--doc-type TYPE] [--unaccented]

--tenant (repeatable) ingests and scores only those tenants; the default is all of them.
--kind (repeatable) scores only those question kinds; the default is all of them.
--split scores only the "tune" or the "holdout" questions; the default is both.
--general-max-tokens overrides AI_CONFIG.general_max_tokens (at most 448) before ingest.
--table-target-tokens overrides AI_CONFIG.table_target_tokens (at most 448) before ingest.
--doc-type forces one document type for every document; the default detects it per document.
--unaccented asks every question without Vietnamese accents, as many people type.

Writes reports/<label>.json (config, per-question records, summaries) and reports/<label>.md.
The Chroma index lives in .work/chroma/<label>/ and is rebuilt unless --reuse-index;
--reuse-index refuses to run unless reports/<label>.json used the same general_max_tokens,
table_target_tokens and doc_type.
"""

import argparse
import asyncio
import json
import os
import shutil
import sys
import time
from dataclasses import replace
from pathlib import Path
from typing import get_args

import fitz
from docite_ai.citations import MARKER
from docite_ai.types import DocType

from dataset import (
    KIND_COUNTS,
    ROOT,
    SPLITS,
    load_manifest,
    load_questions,
    pdf_path,
    validate,
)
from metrics.retrieval import (
    Hit,
    QuestionResult,
    contains_all,
    first_relevant_rank,
    summarize,
)
from metrics.rouge import rouge_l_f1

WORK_ROOT = ROOT / ".work"
REPORTS_DIR = ROOT / "reports"
D4_WRONG_DOCUMENT = 0.10
D4_WRONG_DOCUMENT_CONFUSABLE = 0.20
RATE_LIMIT_RETRIES = 3
RATE_LIMIT_WAIT_S = 20
# "passage: " + a 48-token header + a 448-token chunk stays within e5-small's 512 tokens.
MAX_CHUNK_TOKENS = 448

METRICS = [
    ("n_questions", "Questions"),
    ("recall_at_5", "Recall@5"),
    ("context_completeness", "Context completeness"),
    ("mrr", "MRR"),
    ("wrong_document_rate", "Wrong-document rate"),
    ("wrong_document_rate_confusable", "Wrong-document rate (confusable)"),
    ("no_source_accuracy", "No-source accuracy"),
    ("false_refusal_rate", "False refusal rate"),
    ("not_found_accuracy", "Not-found accuracy (answers)"),
    ("false_not_found_rate", "False not-found rate (answers)"),
    ("cross_tenant_leaks", "Cross-tenant leaks"),
    ("latency_p50_ms", "Latency p50 (ms)"),
    ("latency_p95_ms", "Latency p95 (ms)"),
    ("rouge_l_f1", "ROUGE-L F1"),
]


def prepare_chroma_dir(label: str, reuse: bool) -> Path:
    directory = WORK_ROOT / "chroma" / label
    if directory.exists() and not reuse:
        shutil.rmtree(directory)
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _fmt(value) -> str:
    if value is None:
        return "n/a"
    if isinstance(value, float):
        return f"{value:.3f}"
    return str(value)


def render_report(
    label: str,
    config: dict,
    overall: dict,
    per_tenant: dict[str, dict],
    ingest_s_per_100_pages: float | None,
) -> str:
    wrong = overall.get("wrong_document_rate") or 0.0
    wrong_confusable = overall.get("wrong_document_rate_confusable") or 0.0
    fired = wrong > D4_WRONG_DOCUMENT or wrong_confusable > D4_WRONG_DOCUMENT_CONFUSABLE
    leaks = overall.get("cross_tenant_leaks", 0)
    ingest = (
        "n/a (index reused)"
        if ingest_s_per_100_pages is None
        else f"{ingest_s_per_100_pages:.1f} s per 100 pages"
    )
    lines = [
        f"# Eval report: {label}",
        "",
        (
            f"- D4 trigger: {'FIRED' if fired else 'not fired'} (wrong-document rate "
            f"{_fmt(wrong)}, fires above {D4_WRONG_DOCUMENT}; confusable "
            f"{_fmt(wrong_confusable)}, fires above {D4_WRONG_DOCUMENT_CONFUSABLE})"
        ),
        f"- Cross-tenant leaks: {leaks}" + (" — LEAK" if leaks else ""),
        f"- Ingest: {ingest}",
    ]
    if "generation_failed" in overall:
        lines.append(f"- Generation failed: {overall['generation_failed']}")
    tenants = sorted(per_tenant)
    lines += [
        "",
        "## Metrics",
        "",
        "| Metric | Overall | " + " | ".join(tenants) + " |",
        "|---|---|" + "---|" * len(tenants),
    ]
    for key, name in METRICS:
        cells = [_fmt(overall.get(key))] + [
            _fmt(per_tenant[t].get(key)) for t in tenants
        ]
        lines.append(f"| {name} | " + " | ".join(cells) + " |")
    lines += ["", "## Config", "", "| Key | Value |", "|---|---|"]
    lines += [f"| {key} | {value} |" for key, value in config.items()]
    return "\n".join(lines) + "\n"


async def _generate(pipeline, question, document_ids: list[str]):
    """Return (answer text, ROUGE-L F1, failed, said not found).

    A refusal scores 0.0; a question without a reference answer has no score.
    Rate limits are retried; any other Groq API error marks the question failed so
    the run keeps its results instead of aborting.
    """
    from groq import APIError, RateLimitError

    for attempt in range(RATE_LIMIT_RETRIES + 1):
        try:
            answer = await pipeline.answer_question(
                question.text, question.tenant_id, document_ids
            )
        except RateLimitError:
            if attempt == RATE_LIMIT_RETRIES:
                return None, None, True, None
            await asyncio.sleep(RATE_LIMIT_WAIT_S)
            continue
        except APIError as exc:
            print(f"generation failed: {type(exc).__name__}")
            return None, None, True, None
        if question.reference_answer is None:
            score = None
        elif answer.has_source:
            score = rouge_l_f1(MARKER.sub("", answer.text), question.reference_answer)
        else:
            score = 0.0
        return answer.text, score, False, not answer.has_source
    return None, None, True, None


async def cross_tenant_probe(
    pipeline, text: str, tenant_id: str, own_ids: list[str], all_ids: list[str]
) -> int:
    """Count hits outside the tenant when retrieval is offered every corpus document.

    Passing only the tenant's own ids would let the document filter hide a broken
    tenant filter, so the probe relies on the tenant_id filter alone.
    """
    chunks = await pipeline.retrieve(text, tenant_id, all_ids)
    return sum(c.chunk.document_id not in own_ids for c in chunks)


async def _run(
    args, manifest: dict, questions: list, page_counts: dict[str, int]
) -> None:
    from docite_ai import pipeline
    from docite_ai.config import AI_CONFIG
    from docite_ai.retrieval.hybrid import fold

    if args.unaccented:
        questions = [replace(q, text=fold(q.text)) for q in questions]
    if args.threshold is not None:
        # retrieve() reads the threshold on every call; recorded in config below.
        AI_CONFIG.no_source_threshold = args.threshold
    # chunk_document() reads the budgets per call; recorded in config below.
    if args.general_max_tokens is not None:
        AI_CONFIG.general_max_tokens = args.general_max_tokens
    if args.table_target_tokens is not None:
        AI_CONFIG.table_target_tokens = args.table_target_tokens
    if args.reuse_index:
        # The index keeps the chunks it was built with; mixing chunkings skews results.
        previous = REPORTS_DIR / f"{args.label}.json"
        stored = (
            json.loads(previous.read_text(encoding="utf-8"))["config"]
            if previous.exists()
            else {}
        )
        for key, value in {
            "general_max_tokens": AI_CONFIG.general_max_tokens,
            "table_target_tokens": AI_CONFIG.table_target_tokens,
            "doc_type": args.doc_type,
        }.items():
            if stored.get(key) != value:
                sys.exit(
                    f"--reuse-index: {previous.name} has {key}={stored.get(key)}, "
                    f"this run uses {value}; rerun without --reuse-index"
                )
    filenames = {
        d["document_id"]: d["filename"]
        for t in manifest["tenants"]
        for d in t["documents"]
    }

    documents = {
        t["tenant_id"]: [d["document_id"] for d in t["documents"]]
        for t in manifest["tenants"]
        if not args.tenant or t["tenant_id"] in args.tenant
    }

    ingest_seconds, ingest_pages, ingest_records = 0.0, 0, []
    for tenant_id, document_ids in documents.items():
        present = (
            await pipeline.list_document_vector_ids(tenant_id)
            if args.reuse_index
            else set()
        )
        for document_id in document_ids:
            if document_id in present:
                continue
            started = time.perf_counter()
            # The manifest filename is the upload name, so embedded titles match production.
            chunks, _, chunk_method = await pipeline.ingest_document(
                document_id,
                tenant_id,
                filenames[document_id],
                pdf_path(document_id).read_bytes(),
                doc_type=args.doc_type,
            )
            seconds = time.perf_counter() - started
            ingest_seconds += seconds
            ingest_pages += page_counts[document_id]
            ingest_records.append(
                {
                    "document_id": document_id,
                    "pages": page_counts[document_id],
                    "seconds": seconds,
                    "chunk_method": chunk_method,
                    "chunks": len(chunks),
                }
            )
            print(
                f"ingested {document_id} ({chunk_method}, {len(chunks)} chunks): "
                f"{page_counts[document_id]} pages in {seconds:.1f}s"
            )
    per_100 = ingest_seconds / ingest_pages * 100 if ingest_pages else None

    # Every corpus document, so the probe also covers tenants left out by --tenant.
    all_ids = [d["document_id"] for t in manifest["tenants"] for d in t["documents"]]
    # A tenant's first search builds its BM25 index; keep that out of the latencies.
    # A made-up text could be refused before BM25, so ask one of the tenant's questions.
    for tenant_id, document_ids in documents.items():
        warm_up = next(q.text for q in questions if q.tenant_id == tenant_id)
        await pipeline.retrieve(warm_up, tenant_id, document_ids)

    selected = [
        q
        for q in questions
        if q.tenant_id in documents
        and (not args.kind or q.kind in args.kind)
        and args.split in (None, q.split)
    ]
    selected = selected[: args.limit] if args.limit else selected
    results, records, generation_failed = [], [], 0
    for number, question in enumerate(selected, start=1):
        document_ids = documents[question.tenant_id]
        started = time.perf_counter()
        chunks = await pipeline.retrieve(
            question.text, question.tenant_id, document_ids
        )
        latency_ms = (time.perf_counter() - started) * 1000
        hits = tuple(
            Hit(c.chunk.document_id, c.chunk.page_number, c.chunk.page_end)
            for c in chunks
        )
        leaked = sum(hit.document_id not in document_ids for hit in hits)
        leaked += await cross_tenant_probe(
            pipeline, question.text, question.tenant_id, document_ids, all_ids
        )
        complete = None
        if question.must_contain:
            truth_ids = {truth.document_id for truth in question.answers}
            shown = [
                f"{c.chunk.section_path}\n{c.chunk.text}"
                for c in chunks[:5]
                if c.chunk.document_id in truth_ids
                and contains_all([c.chunk.text], (question.column_name,))
            ]
            complete = contains_all(shown, question.must_contain)
        answer_text, rouge, failed, said_not_found = None, None, False, None
        if args.with_generation:
            answer_text, rouge, failed, said_not_found = await _generate(
                pipeline, question, document_ids
            )
            generation_failed += failed
        result = QuestionResult(
            question, hits, latency_ms, leaked, rouge, complete, said_not_found
        )
        results.append(result)
        records.append(
            {
                "id": question.id,
                "tenant_id": question.tenant_id,
                "kind": question.kind,
                "hits": [
                    [
                        c.chunk.document_id,
                        c.chunk.page_number,
                        c.chunk.page_end,
                        round(c.score, 4),
                    ]
                    for c in chunks
                ],
                "first_relevant_rank": first_relevant_rank(hits, question.answers),
                "complete": complete,
                "latency_ms": latency_ms,
                "leaked": leaked,
                "rouge_l": rouge,
                "answer": answer_text,
                "said_not_found": said_not_found,
                "generation_failed": failed,
            }
        )
        if number % 10 == 0 or number == len(selected):
            print(f"{number}/{len(selected)} questions")

    overall = summarize(results)
    if args.with_generation:
        overall["generation_failed"] = generation_failed
    per_tenant = {
        t: summarize([r for r in results if r.question.tenant_id == t])
        for t in documents
        if any(r.question.tenant_id == t for r in results)
    }
    kinds = sorted({r.question.kind for r in results})
    per_kind = {
        k: summarize([r for r in results if r.question.kind == k]) for k in kinds
    }
    config = {
        "label": args.label,
        "limit": args.limit,
        "kind": args.kind,
        "split": args.split,
        "with_generation": args.with_generation,
        "doc_type": args.doc_type,
        "unaccented": args.unaccented,
        **AI_CONFIG.model_dump(mode="json"),
    }

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "config": config,
        "ingest": {"seconds_per_100_pages": per_100, "documents": ingest_records},
        "summary": {"overall": overall, "per_tenant": per_tenant, "per_kind": per_kind},
        "records": records,
    }
    json_path = REPORTS_DIR / f"{args.label}.json"
    json_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    md_path = REPORTS_DIR / f"{args.label}.md"
    md_path.write_text(
        render_report(args.label, config, overall, per_tenant, per_100),
        encoding="utf-8",
    )
    print(f"wrote {json_path} and {md_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--label", required=True)
    parser.add_argument("--reuse-index", action="store_true")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--with-generation", action="store_true")
    parser.add_argument(
        "--threshold", type=float, help="override AI_CONFIG.no_source_threshold"
    )
    parser.add_argument(
        "--tenant", action="append", help="only this tenant (repeatable); default all"
    )
    parser.add_argument(
        "--kind",
        action="append",
        choices=KIND_COUNTS,
        help="only this question kind (repeatable); default all",
    )
    parser.add_argument(
        "--split",
        choices=SPLITS,
        help="only the questions settings are tuned on, or the held-out ones",
    )
    parser.add_argument(
        "--general-max-tokens",
        type=int,
        help=f"override AI_CONFIG.general_max_tokens (1..{MAX_CHUNK_TOKENS})",
    )
    parser.add_argument(
        "--table-target-tokens",
        type=int,
        help=f"override AI_CONFIG.table_target_tokens (1..{MAX_CHUNK_TOKENS})",
    )
    parser.add_argument(
        "--doc-type",
        choices=get_args(DocType),
        help="force this type for every document; default auto-detects",
    )
    parser.add_argument(
        "--unaccented",
        action="store_true",
        help="strip the Vietnamese accents from every question",
    )
    args = parser.parse_args()
    for flag, size in (
        ("--general-max-tokens", args.general_max_tokens),
        ("--table-target-tokens", args.table_target_tokens),
    ):
        if size is not None and not 0 < size <= MAX_CHUNK_TOKENS:
            sys.exit(
                f"{flag} must be 1..{MAX_CHUNK_TOKENS}: a larger chunk plus "
                "the passage prefix and header overflows e5-small's 512-token input"
            )

    manifest = load_manifest(ROOT / "datasets" / "manifest.json")
    unknown = set(args.tenant or ()) - {t["tenant_id"] for t in manifest["tenants"]}
    if unknown:
        sys.exit(f"unknown tenant: {', '.join(sorted(unknown))}")
    questions = load_questions(ROOT / "datasets" / "questions.jsonl")
    # Only the selected tenants need their PDFs, e.g. t1-t3 runs without the t4 decks.
    tenants = [
        t
        for t in manifest["tenants"]
        if not args.tenant or t["tenant_id"] in args.tenant
    ]
    page_counts = {}
    for tenant in tenants:
        for document in tenant["documents"]:
            with fitz.open(pdf_path(document["document_id"])) as pdf:
                page_counts[document["document_id"]] = pdf.page_count
    selected_ids = {t["tenant_id"] for t in tenants}
    problems = validate(
        {**manifest, "tenants": tenants},
        [q for q in questions if q.tenant_id in selected_ids],
        page_counts,
    )
    if problems:
        sys.exit("dataset invalid:\n" + "\n".join(problems))
    if args.with_generation and not os.environ.get("GROQ_API_KEY"):
        sys.exit("GROQ_API_KEY is not set; it is required for --with-generation")

    # docite_ai reads CHROMA_DIR when it is first imported, inside _run().
    os.environ["CHROMA_DIR"] = str(prepare_chroma_dir(args.label, args.reuse_index))
    asyncio.run(_run(args, manifest, questions, page_counts))


if __name__ == "__main__":
    main()
