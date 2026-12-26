"""Manifest and question-set validation (Global Constraints of the Phase 0 plan)."""

import hashlib
import json
from collections import Counter

import pytest

from dataset import ROOT, load_questions, validate, verify_sha256
from metrics.retrieval import GroundTruth, Question


def manifest():
    def tenant(n):
        docs = [
            {
                "document_id": f"t{n}-d{m}",
                "url": f"https://x/{n}{m}.pdf",
                "sha256": "a" * 64,
            }
            for m in (1, 2, 3)
        ]
        docs.append(
            {
                "document_id": f"t{n}-mix",
                "parts": [
                    {"url": "https://x/p.pdf", "pages": [1, 5], "sha256": "b" * 64}
                ],
            }
        )
        return {"tenant_id": f"eval-t{n}", "documents": docs}

    return {"tenants": [tenant(1), tenant(2)]}


PAGES = {
    f"t{n}-{d}": (15 if d == "mix" else 120)
    for n in (1, 2)
    for d in ("d1", "d2", "d3", "mix")
}


def questions():
    items = []
    for n in (1, 2):
        mix = [("answerable", 33), ("confusable", 11), ("no_answer", 23)]
        for kind, count in mix:
            for i in range(count):
                answers = (
                    () if kind == "no_answer" else (GroundTruth(f"t{n}-d1", (3,)),)
                )
                reference = None if kind == "no_answer" else "Đáp án."
                items.append(
                    Question(
                        f"t{n}-{kind}-{i}", f"eval-t{n}", "?", kind, answers, reference
                    )
                )
    return items


def replace(items, index, **changes):
    item = items[index]
    items[index] = Question(**{**item.__dict__, **changes})
    return items


def test_checksum_mismatch_raises(tmp_path):
    path = tmp_path / "a.pdf"
    path.write_bytes(b"%PDF-1.4 data")
    verify_sha256(path, hashlib.sha256(b"%PDF-1.4 data").hexdigest())
    with pytest.raises(ValueError, match="a.pdf"):
        verify_sha256(path, "0" * 64)


def test_validate_accepts_valid_fixture():
    assert validate(manifest(), questions(), PAGES) == []


@pytest.mark.parametrize(
    "changes",
    [
        {"answers": (GroundTruth("t9-d1", (3,)),)},  # unknown document
        {"answers": (GroundTruth("t2-d1", (3,)),)},  # another tenant's document
        {"answers": (GroundTruth("t1-d1", (121,)),)},  # past the last page
        {"answers": ()},  # answerable without ground truth
        {"reference_answer": "  "},  # answerable without reference
    ],
)
def test_validate_rejects_bad_ground_truth(changes):
    assert len(validate(manifest(), replace(questions(), 0, **changes), PAGES)) == 1


def test_validate_rejects_no_answer_with_truth_or_reference():
    no_answer = next(i for i, q in enumerate(questions()) if q.kind == "no_answer")
    with_truth = replace(questions(), no_answer, answers=(GroundTruth("t1-d1", (3,)),))
    with_reference = replace(questions(), no_answer, reference_answer="x")
    assert len(validate(manifest(), with_truth, PAGES)) == 1
    assert len(validate(manifest(), with_reference, PAGES)) == 1


def test_validate_enforces_corpus_rules():
    two_docs = manifest()
    del two_docs["tenants"][0]["documents"][2]
    assert validate(
        two_docs, [q for q in questions() if "d3" not in str(q.answers)], PAGES
    )

    short = {**PAGES, "t1-d2": 99}
    assert validate(manifest(), questions(), short)

    duplicate = manifest()
    duplicate["tenants"][1]["documents"][0]["document_id"] = "t1-d1"
    assert validate(duplicate, questions(), PAGES)

    no_mix = manifest()
    no_mix["tenants"][0]["documents"].pop()
    assert validate(no_mix, questions(), PAGES)

    assert validate(manifest(), questions()[1:], PAGES)  # 32 answerable in tenant 1


def test_validate_requires_sha256_on_every_source():
    single = manifest()
    del single["tenants"][0]["documents"][0]["sha256"]
    part = manifest()
    del part["tenants"][1]["documents"][3]["parts"][0]["sha256"]
    for broken in (single, part):
        problems = validate(broken, questions(), PAGES)
        assert len(problems) == 1 and "sha256" in problems[0]


def test_load_questions_reads_jsonl(tmp_path):
    path = tmp_path / "q.jsonl"
    line = {
        "id": "q1",
        "tenant_id": "eval-t1",
        "question": "Hỏi?",
        "kind": "answerable",
        "answers": [{"document_id": "t1-d1", "pages": [3, 4]}],
        "reference_answer": "Đáp.",
    }
    path.write_text(json.dumps(line, ensure_ascii=False) + "\n\n", encoding="utf-8")
    assert load_questions(path) == [
        Question(
            "q1",
            "eval-t1",
            "Hỏi?",
            "answerable",
            (GroundTruth("t1-d1", (3, 4)),),
            "Đáp.",
        )
    ]


def with_slides(pages):
    """The default fixture plus a slides-profile tenant of two local decks."""
    slides = manifest()
    slides["tenants"].append(
        {
            "tenant_id": "eval-t4",
            "profile": "slides",
            "documents": [
                {
                    "document_id": f"t4-d{m}",
                    "path": f"data/raw/unit-{m}.pdf",
                    "sha256": "c" * 64,
                }
                for m in (1, 2)
            ],
        }
    )
    return slides, {**PAGES, "t4-d1": pages, "t4-d2": pages}


def slides_questions(answerable, confusable, no_answer):
    items = []
    for kind, count in [
        ("answerable", answerable),
        ("confusable", confusable),
        ("no_answer", no_answer),
    ]:
        for i in range(count):
            answers = () if kind == "no_answer" else (GroundTruth("t4-d2", (5,)),)
            reference = None if kind == "no_answer" else "Answer."
            items.append(
                Question(f"t4-{kind}-{i}", "eval-t4", "?", kind, answers, reference)
            )
    return questions() + items


def test_slides_profile_tenant_uses_slide_rules():
    # 2 decks of 20+ pages, no stitched doc, mix answerable 19 / confusable 4 / no_answer 10
    slides, counts = with_slides(pages=25)
    assert validate(slides, slides_questions(19, 4, 10), counts) == []


def test_slides_profile_rejects_short_decks_and_wrong_mix():
    slides, counts = with_slides(pages=12)
    problems = validate(slides, slides_questions(18, 4, 10), counts)
    assert any("< 20" in p for p in problems)
    assert any("question mix" in p for p in problems)


def test_slides_profile_rejects_stitched_document():
    slides, counts = with_slides(pages=25)
    slides["tenants"][2]["documents"].append(
        {
            "document_id": "t4-mix",
            "parts": [{"url": "https://x/p.pdf", "pages": [1, 5], "sha256": "b" * 64}],
        }
    )
    problems = validate(slides, slides_questions(19, 4, 10), {**counts, "t4-mix": 5})
    assert any("stitched" in p for p in problems)


def test_default_profile_rules_unchanged():
    assert validate(manifest(), questions(), PAGES) == []
    # The same two decks without the slides profile are judged by the default rules.
    default, counts = with_slides(pages=25)
    del default["tenants"][2]["profile"]
    problems = validate(default, slides_questions(19, 4, 10), counts)
    assert any("at least 3" in p for p in problems)
    assert any("stitched" in p for p in problems)
    assert any("< 100" in p for p in problems)
    assert any("question mix" in p for p in problems)


@pytest.mark.parametrize(
    "document",
    [
        {"document_id": "t1-d1", "sha256": "a" * 64},
        {
            "document_id": "t1-d1",
            "url": "https://x/a.pdf",
            "path": "a.pdf",
            "sha256": "a" * 64,
        },
        {"document_id": "t1-d1", "path": "a.pdf", "parts": [], "sha256": "a" * 64},
    ],
)
def test_document_needs_exactly_one_of_url_path_or_parts(document):
    broken = manifest()
    broken["tenants"][0]["documents"][0] = document
    problems = validate(broken, questions(), PAGES)
    assert any("exactly one of url, path or parts" in p for p in problems)


def small_tenant():
    """A small-profile tenant of three local 25-page PDFs with 19/4/10 questions."""
    small = {
        "tenants": [
            {
                "tenant_id": "eval-t5",
                "profile": "small",
                "documents": [
                    {
                        "document_id": f"t5-d{m}",
                        "path": f"data/raw/p{m}.pdf",
                        "sha256": "d" * 64,
                    }
                    for m in (1, 2, 3)
                ],
            }
        ]
    }
    items = [
        Question(f"t5-{kind}-{i}", "eval-t5", "?", kind, truth, reference, needles)
        for kind, count, truth, reference, needles in [
            ("answerable", 19, (GroundTruth("t5-d1", (5,)),), "Đáp.", ("Bước 2",)),
            ("confusable", 4, (GroundTruth("t5-d2", (5,)),), "Đáp.", ("Bước 3",)),
            ("no_answer", 10, (), None, ()),
        ]
        for i in range(count)
    ]
    return small, items, {f"t5-d{m}": 25 for m in (1, 2, 3)}


def test_small_profile_uses_slides_rules():
    assert validate(*small_tenant()) == []


def test_small_profile_requires_must_contain():
    small, items, counts = small_tenant()
    [problem] = validate(small, replace(items, 0, must_contain=()), counts)
    assert "t5-answerable-0" in problem and "must_contain" in problem


def test_load_questions_reads_must_contain_and_column_name(tmp_path):
    path = tmp_path / "q.jsonl"
    line = {
        "id": "q1",
        "tenant_id": "eval-t5",
        "question": "Hỏi?",
        "kind": "answerable",
        "answers": [{"document_id": "t5-d1", "pages": [3]}],
        "reference_answer": "Đáp.",
        "must_contain": ["1.280,4"],
        "column_name": "Xây dựng",
        "split": "holdout",
    }
    path.write_text(json.dumps(line, ensure_ascii=False), encoding="utf-8")
    [question] = load_questions(path)
    assert (question.must_contain, question.column_name) == (("1.280,4",), "Xây dựng")
    assert question.split == "holdout"


def test_validate_rejects_unknown_split():
    [problem] = validate(manifest(), replace(questions(), 0, split="holdot"), PAGES)
    assert "split" in problem


def test_committed_questions_are_180_tune_and_120_holdout():
    items = load_questions(ROOT / "datasets" / "questions.jsonl")
    assert Counter(q.split for q in items) == {"tune": 180, "holdout": 120}
    assert len({q.text for q in items}) == 300
