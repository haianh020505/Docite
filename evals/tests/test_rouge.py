"""ROUGE-L F1 over Vietnamese syllable tokens."""

import unicodedata

import pytest

from metrics.rouge import rouge_l_f1, tokenize_vi


def test_identical_text_scores_one():
    assert (
        rouge_l_f1(
            "Người lao động được nghỉ 12 ngày", "Người lao động được nghỉ 12 ngày"
        )
        == 1.0
    )


def test_known_lcs_value():
    assert rouge_l_f1("a b c d", "a c d e f") == pytest.approx(2 / 3)


def test_empty_scores_zero():
    assert rouge_l_f1("", "a b") == 0.0
    assert rouge_l_f1("a b", "") == 0.0


def test_nfd_and_nfc_match():
    assert rouge_l_f1(unicodedata.normalize("NFD", "Hà Nội"), "Hà Nội") == 1.0


def test_punctuation_and_case_ignored():
    assert tokenize_vi("Điều 5.") == ["điều", "5"]
    assert rouge_l_f1("Điều 5.", "điều 5") == 1.0
