"""BM25 search over one organization's chunks."""

import unicodedata

import pytest

from docite_ai.retrieval.hybrid import (
    SparseIndex,
    fold,
    fuse,
    search_text,
    typed_without_accents,
    words,
)
from docite_ai.types import PageChunk, RetrievedChunk


def chunk(text: str, document_id: str = "d1", index: int = 0) -> PageChunk:
    return PageChunk(text, document_id, "luat-doanh_nghiep.pdf", 1, index)


CHUNKS = [
    chunk("Phạt tiền về buôn lậu", index=0),
    chunk("Hồ sơ đăng ký", index=1),
    chunk("Thời hạn nộp", index=2),
    chunk("Phạt cảnh cáo", "d2"),
]


def test_words_are_lowercase_syllables_with_accents() -> None:
    assert words("Điều 188, KHOẢN 2.") == ["điều", "188", "khoản", "2"]
    assert words(unicodedata.normalize("NFD", "Khoản")) == ["khoản"]


def test_search_text_holds_title_and_section() -> None:
    section = PageChunk("Nội dung", "d1", "luat-doanh_nghiep.pdf", 1, 0, 1, "Chương I")
    assert search_text(section) == "luat doanh nghiep Chương I\nNội dung"


def test_search_ranks_exact_words_first_and_skips_the_rest() -> None:
    hits = SparseIndex(CHUNKS).search("buôn lậu", 30, ["d1", "d2"])
    assert [h.chunk.text for h in hits] == ["Phạt tiền về buôn lậu"]


def test_search_returns_only_the_given_documents() -> None:
    assert SparseIndex(CHUNKS).search("cảnh cáo", 30, ["d1"]) == []


@pytest.mark.parametrize("chunks", [[], [PageChunk("…", "d1", "-.pdf", 1, 0)]])
def test_sparse_index_without_words_finds_nothing(chunks: list[PageChunk]) -> None:
    assert SparseIndex(chunks).search("phạt", 30, ["d1"]) == []


def test_question_without_words_finds_nothing() -> None:
    assert SparseIndex(CHUNKS).search("???", 30, ["d1"]) == []


def test_fold_drops_accents() -> None:
    assert fold("Điều khoản sửa đổi, HACCP") == "Dieu khoan sua doi, HACCP"


def test_question_without_accents_finds_accented_text() -> None:
    hits = SparseIndex(CHUNKS).search("buon lau", 30, ["d1", "d2"])
    assert [h.chunk.text for h in hits] == ["Phạt tiền về buôn lậu"]


def test_unaccented_file_name_does_not_hide_an_unaccented_question() -> None:
    # The question's words are all in the file name, which people rarely type with accents.
    texts = ["Hồ sơ", "Thực phẩm"]
    chunks = [PageChunk(t, "d1", "thuc-pham.pdf", 1, i) for i, t in enumerate(texts)]
    # Other documents, so that the file name's words are rare enough to score.
    chunks += [PageChunk("Thời hạn nộp", "d2", "khac.pdf", 1, i) for i in range(6)]
    hits = SparseIndex(chunks).search("thuc pham", 30, ["d1", "d2"])
    assert hits[0].chunk.text == "Thực phẩm"


def test_accented_question_does_not_match_other_accents() -> None:
    # "bán" (sell) must not find "bạn" (friend).
    chunks = [chunk("bạn bè", index=0), chunk("hồ sơ", index=1), chunk("thời hạn", index=2)]
    assert SparseIndex(chunks).search("bán", 30, ["d1"]) == []


@pytest.mark.parametrize(
    "question, expected",
    [
        ("thoi han nop ho so", True),
        ("“ho so” nop o dau?", True),  # phone keyboards type curly quotes
        ("Thời hạn nộp hồ sơ", False),
        ("HACCP report", False),
    ],
)
def test_typed_without_accents(question: str, expected: bool) -> None:
    typed = {"thời", "hạn", "nộp", "hồ", "sơ", "haccp", "report"}
    assert typed_without_accents(question, typed, {fold(w) for w in typed}) is expected


def hit(index: int) -> RetrievedChunk:
    return RetrievedChunk(chunk(f"c{index}", index=index), 0.9)


def test_fuse_adds_reciprocal_ranks() -> None:
    fused = fuse([hit(1), hit(2), hit(3)], [hit(3), hit(4)], 3)
    assert [h.chunk.chunk_index for h in fused] == [3, 1, 2]
    assert fused[0].score == pytest.approx(1 / 63 + 1 / 61)


def test_fuse_with_one_empty_list_keeps_the_other() -> None:
    assert [h.chunk.chunk_index for h in fuse([hit(2), hit(1)], [], 12)] == [2, 1]
