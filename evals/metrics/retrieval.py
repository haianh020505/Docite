"""Page-level retrieval metrics for the offline eval (spec section 8).

"Answerable" below means kinds `answerable` and `confusable`; `no_answer` questions
have no ground truth and should be refused.
"""

import math
import unicodedata
from dataclasses import dataclass

ANSWERABLE = ("answerable", "confusable")


@dataclass(frozen=True)
class Hit:
    document_id: str
    page_number: int
    page_end: int


@dataclass(frozen=True)
class GroundTruth:
    document_id: str
    pages: tuple[int, ...]


@dataclass(frozen=True)
class Question:
    id: str
    tenant_id: str
    text: str
    kind: str
    answers: tuple[GroundTruth, ...]
    reference_answer: str | None = None
    # Strings one retrieved chunk must show together to be usable on its own.
    must_contain: tuple[str, ...] = ()
    # Name of the value's table column: must stand in the chunk text, since a section
    # path often holds the same word ("Quyết toán ngân sách 2025").
    column_name: str = ""
    # "holdout" questions only report quality; settings are chosen on "tune" ones.
    split: str = "tune"


@dataclass(frozen=True)
class QuestionResult:
    question: Question
    hits: tuple[Hit, ...]
    latency_ms: float
    leaked: int
    rouge_l: float | None = None
    complete: bool | None = None  # None: the question has no must_contain
    said_not_found: bool | None = None  # None: no answer was generated


def first_relevant_rank(hits, answers) -> int | None:
    """1-based rank of the first hit whose page range contains a ground-truth page."""
    for rank, hit in enumerate(hits, start=1):
        for truth in answers:
            if truth.document_id == hit.document_id and any(
                hit.page_number <= page <= hit.page_end for page in truth.pages
            ):
                return rank
    return None


def _folded(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def contains_all(texts: list[str], needles: tuple[str, ...]) -> bool:
    """True if one text holds every needle, ignoring case and repeated whitespace."""
    folded = [_folded(needle) for needle in needles]
    return any(all(n in text for n in folded) for text in map(_folded, texts))


def _share(flags: list[bool]) -> float | None:
    return sum(flags) / len(flags) if flags else None


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _percentile(values: list[float], p: float) -> float | None:
    """Nearest-rank percentile."""
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(1, math.ceil(p / 100 * len(ordered))) - 1]


def _not_found_rate(results: list[QuestionResult]) -> float | None:
    return _share([r.said_not_found for r in results if r.said_not_found is not None])


def _wrong_top1(result: QuestionResult) -> bool:
    if not result.hits:
        return False
    return result.hits[0].document_id not in {
        t.document_id for t in result.question.answers
    }


def summarize(results: list[QuestionResult]) -> dict[str, float | int | None]:
    answerable = [r for r in results if r.question.kind in ANSWERABLE]
    confusable = [r for r in results if r.question.kind == "confusable"]
    no_answer = [r for r in results if r.question.kind == "no_answer"]
    ranks = [first_relevant_rank(r.hits, r.question.answers) for r in answerable]
    latencies = [r.latency_ms for r in results]
    return {
        "n_questions": len(results),
        "recall_at_5": _share([rank is not None and rank <= 5 for rank in ranks]),
        "context_completeness": _share(
            [r.complete for r in answerable if r.complete is not None]
        ),
        "mrr": _mean([1 / rank if rank else 0.0 for rank in ranks]),
        "wrong_document_rate": _share([_wrong_top1(r) for r in answerable]),
        "wrong_document_rate_confusable": _share([_wrong_top1(r) for r in confusable]),
        "no_source_accuracy": _share([not r.hits for r in no_answer]),
        "false_refusal_rate": _share([not r.hits for r in answerable]),
        "not_found_accuracy": _not_found_rate(no_answer),
        "false_not_found_rate": _not_found_rate(answerable),
        "cross_tenant_leaks": sum(r.leaked for r in results),
        "latency_p50_ms": _percentile(latencies, 50),
        "latency_p95_ms": _percentile(latencies, 95),
        "rouge_l_f1": _mean([r.rouge_l for r in answerable if r.rouge_l is not None]),
    }
