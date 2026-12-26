"""Eval corpus manifest and question set: loading and validation."""

import hashlib
import json
from collections import Counter
from pathlib import Path

from metrics.retrieval import ANSWERABLE, GroundTruth, Question

ROOT = Path(__file__).parent
MIN_PAGES = 100
SPLITS = ("tune", "holdout")
KIND_COUNTS = {"answerable": 33, "confusable": 11, "no_answer": 23}
# Profile "slides" (short decks) and "small" (procedures, reports) hold short single
# documents and no stitched one; "small" questions also need must_contain.
SMALL_PROFILES = ("slides", "small")
SMALL_MIN_PAGES = 20
SMALL_KIND_COUNTS = {"answerable": 19, "confusable": 4, "no_answer": 10}


def load_manifest(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def pdf_path(document_id: str) -> Path:
    return ROOT / "datasets" / "pdfs" / f"{document_id}.pdf"


def verify_sha256(path: Path, expected: str) -> None:
    actual = hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != expected:
        raise ValueError(f"{path.name}: sha256 {actual} != expected {expected}")


def load_questions(path: Path) -> list[Question]:
    questions = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        questions.append(
            Question(
                id=item["id"],
                tenant_id=item["tenant_id"],
                text=item["question"],
                kind=item["kind"],
                answers=tuple(
                    GroundTruth(a["document_id"], tuple(a["pages"]))
                    for a in item.get("answers", [])
                ),
                reference_answer=item.get("reference_answer"),
                must_contain=tuple(item.get("must_contain", ())),
                column_name=item.get("column_name", ""),
                split=item.get("split", "tune"),
            )
        )
    return questions


def _source_keys(document: dict) -> list[str]:
    return [key for key in ("url", "path", "parts") if key in document]


def _validate_manifest(manifest: dict, page_counts: dict[str, int]) -> list[str]:
    problems = []
    seen: set[str] = set()
    for tenant in manifest["tenants"]:
        tenant_id = tenant["tenant_id"]
        profile = tenant.get("profile")
        small = profile in SMALL_PROFILES
        min_single, min_pages = (2, SMALL_MIN_PAGES) if small else (3, MIN_PAGES)
        documents = tenant["documents"]
        single = [d for d in documents if _source_keys(d) in (["url"], ["path"])]
        stitched = [d for d in documents if _source_keys(d) == ["parts"]]
        if len(single) + len(stitched) != len(documents):
            problems.append(
                f"{tenant_id}: each document needs exactly one of url, path or parts"
            )
        if len(single) < min_single:
            problems.append(
                f"{tenant_id}: needs at least {min_single} long documents, "
                f"has {len(single)}"
            )
        if small and stitched:
            problems.append(f"{tenant_id}: a {profile} tenant has no stitched document")
        if not small and not stitched:
            problems.append(f"{tenant_id}: needs a stitched multi-topic document")
        for document in tenant["documents"]:
            document_id = document["document_id"]
            for source in document.get("parts", [document]):
                if not source.get("sha256"):
                    problems.append(f"{document_id}: missing sha256")
            if document_id in seen:
                problems.append(f"{document_id}: duplicate document_id")
            seen.add(document_id)
        for document in single:
            pages = page_counts.get(document["document_id"], 0)
            if pages < min_pages:
                problems.append(
                    f"{document['document_id']}: {pages} pages < {min_pages}"
                )
    return problems


def _validate_question(
    question: Question, documents: set[str], page_counts: dict[str, int]
) -> list[str]:
    problems = []
    if question.kind not in KIND_COUNTS:
        return [f"{question.id}: unknown kind {question.kind}"]
    if question.split not in SPLITS:
        problems.append(f"{question.id}: unknown split {question.split}")
    if question.kind in ANSWERABLE:
        if not question.answers:
            problems.append(f"{question.id}: answerable without ground truth")
        if not (question.reference_answer or "").strip():
            problems.append(f"{question.id}: answerable without reference_answer")
    else:
        if question.answers:
            problems.append(f"{question.id}: no_answer with ground truth")
        if question.reference_answer is not None:
            problems.append(f"{question.id}: no_answer with reference_answer")
    for truth in question.answers:
        if truth.document_id not in documents:
            problems.append(
                f"{question.id}: {truth.document_id} is not a document of its tenant"
            )
            continue
        last = page_counts.get(truth.document_id, 0)
        if not truth.pages or any(page < 1 or page > last for page in truth.pages):
            problems.append(f"{question.id}: pages {truth.pages} outside 1..{last}")
    return problems


def validate(
    manifest: dict, questions: list[Question], page_counts: dict[str, int]
) -> list[str]:
    """Return every problem found; an empty list means the dataset is usable."""
    problems = _validate_manifest(manifest, page_counts)
    documents = {
        t["tenant_id"]: {d["document_id"] for d in t["documents"]}
        for t in manifest["tenants"]
    }
    expected_mix = {
        t["tenant_id"]: SMALL_KIND_COUNTS
        if t.get("profile") in SMALL_PROFILES
        else KIND_COUNTS
        for t in manifest["tenants"]
    }
    needs_strings = {
        t["tenant_id"] for t in manifest["tenants"] if t.get("profile") == "small"
    }
    problems += [
        f"{q.id}: {q.kind} without must_contain"
        for q in questions
        if q.tenant_id in needs_strings and q.kind in ANSWERABLE and not q.must_contain
    ]
    ids = Counter(q.id for q in questions)
    problems += [f"{qid}: duplicate question id" for qid, n in ids.items() if n > 1]
    for question in questions:
        if question.tenant_id not in documents:
            problems.append(f"{question.id}: unknown tenant {question.tenant_id}")
            continue
        problems += _validate_question(
            question, documents[question.tenant_id], page_counts
        )
    for tenant_id, expected in expected_mix.items():
        kinds = Counter(q.kind for q in questions if q.tenant_id == tenant_id)
        if dict(kinds) != expected:
            problems.append(f"{tenant_id}: question mix {dict(kinds)} != {expected}")
    return problems
