"""BM25 search over one organization's chunks."""

import unicodedata

import pytest

from docite_ai.retrieval.hybrid import SparseIndex, search_text, words
from docite_ai.types import PageChunk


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
