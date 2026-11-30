"""Manifest and question-set validation (Global Constraints of the Phase 0 plan)."""

import hashlib
import json

import pytest

from dataset import load_questions, validate, verify_sha256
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
        mix = [("answerable", 24), ("confusable", 8), ("no_answer", 8)]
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

    assert validate(manifest(), questions()[1:], PAGES)  # 23 answerable in tenant 1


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
