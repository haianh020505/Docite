"""Retrieval metric definitions pinned to the spec (section 8)."""

import unicodedata

import pytest

from metrics.retrieval import (
    GroundTruth,
    Hit,
    Question,
    QuestionResult,
    contains_all,
    first_relevant_rank,
    summarize,
)


def question(kind, answers=(), qid="q"):
    return Question(qid, "eval-t1", "?", kind, tuple(answers))


def result(q, hits=(), latency_ms=10.0, leaked=0, rouge_l=None):
    return QuestionResult(q, tuple(hits), latency_ms, leaked, rouge_l)


def test_hit_inside_multi_page_chunk():
    answers = (GroundTruth("d1", (4,)),)
    assert first_relevant_rank([Hit("d1", 3, 5)], answers) == 1
    assert first_relevant_rank([Hit("d1", 3, 3)], answers) is None
    assert first_relevant_rank([Hit("d2", 4, 4)], answers) is None


def test_summarize_known_values():
    truth = (GroundTruth("d1", (7,)),)
    results = [
        result(question("answerable", truth), [Hit("d1", 1, 1), Hit("d1", 7, 7)], 10),
        result(question("confusable", truth), [Hit("d2", 7, 7)], 20),
        result(question("no_answer"), [], 30),
        result(question("answerable", truth), [], 40),
    ]

    summary = summarize(results)

    assert summary["n_questions"] == 4
    assert summary["recall_at_5"] == pytest.approx(1 / 3)
    assert summary["mrr"] == pytest.approx(0.5 / 3)
    assert summary["wrong_document_rate"] == pytest.approx(1 / 3)
    assert summary["wrong_document_rate_confusable"] == pytest.approx(1.0)
    assert summary["no_source_accuracy"] == pytest.approx(1.0)
    assert summary["false_refusal_rate"] == pytest.approx(1 / 3)
    assert summary["cross_tenant_leaks"] == 0
    assert summary["latency_p50_ms"] == 20
    assert summary["latency_p95_ms"] == 40


def test_recall_counts_only_top_5():
    truth = (GroundTruth("d1", (9,)),)
    hits = [Hit("d1", 1, 1)] * 5 + [Hit("d1", 9, 9)]
    summary = summarize([result(question("answerable", truth), hits)])
    assert summary["recall_at_5"] == 0
    assert summary["mrr"] == pytest.approx(1 / 6)


def test_empty_subsets_report_none():
    truth = (GroundTruth("d1", (1,)),)
    summary = summarize(
        [result(question("answerable", truth), [Hit("d1", 1, 1)], leaked=2)]
    )
    assert summary["no_source_accuracy"] is None
    assert summary["wrong_document_rate_confusable"] is None
    assert summary["cross_tenant_leaks"] == 2

    empty = summarize([])
    assert empty["n_questions"] == 0
    assert empty["recall_at_5"] is None


def test_summarize_rouge_l():
    truth = (GroundTruth("d1", (1,)),)
    results = [
        result(question("answerable", truth), rouge_l=0.5),
        result(question("confusable", truth), rouge_l=1.0),
        result(question("answerable", truth), rouge_l=None),
        result(question("no_answer"), rouge_l=0.9),
    ]
    assert summarize(results)["rouge_l_f1"] == pytest.approx(0.75)
    assert summarize(results[2:3])["rouge_l_f1"] is None


def test_summarize_not_found_rates():
    truth = (GroundTruth("d1", (1,)),)

    def results(kind, answers, flags):
        q = question(kind, answers)
        return [QuestionResult(q, (), 1.0, 0, said_not_found=flag) for flag in flags]

    asked = results("no_answer", (), [True, True, False, None])
    asked += results("answerable", truth, [True, False, None])
    asked += results("confusable", truth, [False, False])
    summary = summarize(asked)
    assert summary["not_found_accuracy"] == pytest.approx(2 / 3)
    assert summary["false_not_found_rate"] == pytest.approx(1 / 4)

    not_asked = summarize(
        results("no_answer", (), [None]) + results("answerable", truth, [None])
    )
    assert not_asked["not_found_accuracy"] is None
    assert not_asked["false_not_found_rate"] is None


def test_contains_all_needs_one_text_with_every_string():
    texts = ["| Mã | Xây dựng |\n| 5 | 1.280,4 |", "xây  dựng khác"]
    assert contains_all(texts, ("1.280,4", "XÂY DỰNG"))
    assert contains_all(["xây  \n dựng"], (unicodedata.normalize("NFD", "Xây dựng"),))
    assert not contains_all(["Xây dựng", "1.280,4"], ("1.280,4", "Xây dựng"))


def test_context_completeness_ignores_questions_without_must_contain():
    truth = (GroundTruth("d1", (1,)),)
    results = [
        QuestionResult(question("answerable", truth), (), 1.0, 0, complete=complete)
        for complete in (True, False, None)
    ]
    assert summarize(results)["context_completeness"] == 0.5
    assert summarize(results[2:])["context_completeness"] is None
