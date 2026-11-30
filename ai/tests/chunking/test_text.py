import unicodedata

import pymupdf

from docite_ai.chunking.text import count_tokens, read_pages, truncate_to_tokens


def pdf(texts: list[str], landscape: bool = False) -> bytes:
    width, height = (842, 595) if landscape else (595, 842)
    document = pymupdf.open()
    for text in texts:
        page = document.new_page(width=width, height=height)
        if text:
            # insert_text's built-in Helvetica has no Vietnamese glyphs; htmlbox embeds a font.
            page.insert_htmlbox(page.rect, text)
    return document.tobytes()


def test_count_tokens_is_not_truncated_at_512():
    assert count_tokens("Điều 5. " * 400) > 512


def test_count_tokens_excludes_special_tokens():
    assert count_tokens("") == 0


def test_truncate_to_tokens_respects_limit():
    text = "Chương II " * 100
    result = truncate_to_tokens(text, 48)
    assert count_tokens(result) <= 48
    assert count_tokens(text[: len(result) + 1]) > 48


def test_truncate_to_tokens_returns_a_prefix_of_the_input():
    text = "Chương II " * 100
    assert text.startswith(truncate_to_tokens(text, 48))
    assert truncate_to_tokens("Chương II", 48) == "Chương II"


def test_truncate_to_tokens_keeps_a_whole_word_that_fits():
    text = (
        "Chương II Điều 5. Quyền và nghĩa vụ của người lao động trong doanh nghiệp nhà nước " * 20
    )
    result = truncate_to_tokens(text, 10)
    assert result.endswith("người") and text.startswith(result) and count_tokens(result) <= 10


def test_read_pages_keeps_physical_numbers_for_blank_pages():
    pages = read_pages(pdf(["một", "", "ba"]))
    assert [(p.number, p.text) for p in pages] == [(1, "một"), (2, ""), (3, "ba")]


def test_read_pages_normalizes_nfc_and_reads_orientation():
    pages = read_pages(pdf([unicodedata.normalize("NFD", "Tiếng")], landscape=True))
    assert pages[0].text == unicodedata.normalize("NFC", "Tiếng") and pages[0].landscape
    assert not read_pages(pdf(["Tiếng"]))[0].landscape
