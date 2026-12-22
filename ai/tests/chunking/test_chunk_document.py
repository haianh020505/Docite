import numpy as np
import pymupdf
import pytest

from docite_ai import chunking, pipeline
from docite_ai.chunking import build_header, chunk_document
from docite_ai.chunking.text import _tokenizer, count_tokens, truncate_to_tokens
from docite_ai.config import AI_CONFIG
from docite_ai.types import PageChunk
from tests.chunking.conftest import pdf

LEGAL = pdf(
    [
        "<p>Chương I</p><p>QUY ĐỊNH CHUNG</p><p>Điều 1. Phạm vi điều chỉnh</p>"
        "<p>Quy chế này áp dụng cho sinh viên.</p>",
        "<p>Điều 2. Đối tượng áp dụng</p><p>Sinh viên hệ chính quy.</p>",
        "<p>Điều 3. Giải thích từ ngữ</p><p>Các từ ngữ dưới đây được hiểu như sau.</p>",
    ]
)


class Recorder:
    """Stands in for both the embedder and the vector store."""

    def __init__(self) -> None:
        self.texts: list[str] = []
        self.chunks: list[PageChunk] = []
        self.batch_sizes: list[int] = []

    def embed(self, texts, batch_size=256):
        self.texts += texts
        self.batch_sizes.append(batch_size)
        return [np.zeros(3) for _ in texts]

    async def upsert(self, chunks, embeddings, tenant_id) -> None:
        self.chunks = list(chunks)


@pytest.fixture
def recorder(monkeypatch) -> Recorder:
    recorder = Recorder()
    monkeypatch.setattr(pipeline, "_embedder", recorder)
    monkeypatch.setattr(pipeline, "_vector_store", recorder)
    return recorder


def test_override_wins_over_detection():
    assert chunk_document(LEGAL, "a.pdf", None)[2] == "legal"
    assert chunk_document(LEGAL, "a.pdf", "general")[2] == "general"


def test_auto_detects_when_no_override():
    pieces, page_count, applied, _ = chunk_document(LEGAL, "a.pdf", None)
    assert (page_count, applied) == (3, "legal")
    assert [p.section_path for p in pieces] == [
        "Chương I QUY ĐỊNH CHUNG › Điều 1. Phạm vi điều chỉnh",
        "Chương I QUY ĐỊNH CHUNG › Điều 2. Đối tượng áp dụng",
        "Chương I QUY ĐỊNH CHUNG › Điều 3. Giải thích từ ngữ",
    ]


@pytest.fixture
def parses(monkeypatch) -> list[bytes]:
    """Replace the slow markdown parser with a page that is a table; record its calls."""
    calls = []

    def markdown_pages(file_bytes: bytes) -> list[tuple[int, str]]:
        calls.append(file_bytes)
        return [(1, "# Kết quả\n\n|Mã|Giá|\n|---|---|\n|5|20|")]

    monkeypatch.setattr(chunking, "markdown_pages", markdown_pages)
    return calls


def test_auto_detects_report_and_dispatches(parses):
    pieces, _, applied, _ = chunk_document(pdf(["Nội dung"]), "a.pdf", None)
    assert applied == "report"
    assert [(p.text, p.section_path) for p in pieces] == [("| Mã | Giá |\n| 5 | 20 |", "Kết quả")]


def test_markdown_is_parsed_at_most_once(parses):
    chunk_document(pdf(["Nội dung"]), "a.pdf", None)
    assert len(parses) == 1


def test_legal_document_never_parses_markdown(parses):
    chunk_document(LEGAL, "a.pdf", None)
    assert parses == []


def test_forced_general_ignores_tables(parses):
    pieces, _, applied, _ = chunk_document(pdf(["Nội dung"]), "a.pdf", "general")
    assert applied == "general" and pieces[0].text.startswith("Kết quả\n\n|Mã|Giá|")


def test_auto_detects_procedure_even_with_tables(parses):
    texts = [f"Bước {n}: Tiếp nhận" for n in range(1, 4)]
    assert chunk_document(pdf(texts), "a.pdf", None)[2] == "procedure"


def test_title_is_filename_stem():
    document = pymupdf.open(stream=pdf(["Nội dung"]), filetype="pdf")
    document.set_metadata({"title": "Presentation"})
    assert chunk_document(document.tobytes(), "Quy_che-2024.pdf", None)[3] == "Quy che 2024"


def test_max_tokens_are_read_at_call_time(monkeypatch):
    text = pdf(["<p>" + "Sinh viên phải hoàn thành học phần đúng hạn. " * 25 + "</p>"])
    default = chunk_document(text, "a.pdf", "general")[0]
    monkeypatch.setattr(AI_CONFIG, "general_max_tokens", 64)
    pieces = chunk_document(text, "a.pdf", "general")[0]
    assert len(pieces) > len(default)
    assert all(count_tokens(p.text) <= 64 for p in pieces)


def test_header_drops_outer_path_levels_first():
    inner = "Điều 5. Đăng ký học phần"
    outer = ("Chương II TỔ CHỨC ĐÀO TẠO " * 6).strip()
    middle = "Mục 1 ĐĂNG KÝ"
    assert build_header("Quy chế", f"{middle} › {inner}") == f"Quy chế › {middle} › {inner}"
    assert build_header("Quy chế", f"{outer} › {middle} › {inner}") == (
        f"Quy chế › {middle} › {inner}"
    )
    assert build_header("Quy chế", f"{outer} › {outer} › {inner}") == f"Quy chế › {inner}"
    assert build_header("Quy chế", "") == "Quy chế"


def test_header_too_long_even_with_innermost_level_is_truncated():
    long_title = build_header("Quy chế đào tạo " * 30, "Chương I › Điều 5. Đăng ký")
    long_inner = build_header("Quy chế", "Chương I › " + "Điều 5. Đăng ký học phần " * 30)
    assert 0 < count_tokens(long_title) <= 48 and long_title.startswith("Quy chế đào tạo")
    assert 0 < count_tokens(long_inner) <= 48 and long_inner.startswith("Quy chế › Điều 5.")


LONG_TITLE = "Sổ tay nghiệp vụ chăm sóc khách hàng " * 5


def test_header_keeps_procedure_name_and_step_range():
    path = "Phần một › Quy trình hoàn tiền cho khách hàng › Bước 4–7"
    header = build_header(LONG_TITLE, path)
    assert header.endswith("Quy trình hoàn tiền cho khách hàng › Bước 4–7")
    assert header.startswith("Sổ tay") and count_tokens(header) <= 48
    assert build_header("Sổ tay", path) == f"Sổ tay › {path}"
    assert build_header("Sổ tay", "Bước 4") == "Sổ tay › Bước 4"


def test_header_never_loses_the_step_range():
    header = build_header(LONG_TITLE, f"Quy trình {'hoàn tiền ' * 40}› Bước 4–7")
    assert header.startswith("Quy trình hoàn tiền") and header.endswith(" › Bước 4–7")
    assert count_tokens(header) <= 48
    assert build_header(LONG_TITLE, "Bước 4").endswith(" › Bước 4")


async def test_table_and_step_chunks_fit_512(monkeypatch, recorder):
    words = truncate_to_tokens("Nhân viên kiểm tra hồ sơ. " * 200, 440)
    rows = "\n".join(f"|{n}|Nhân viên kiểm tra hồ sơ số {n}|" for n in range(80))
    markdown = (
        f"# Quy trình {'hoàn tiền ' * 40}\n\nBước 1: Nhận {words}\n\n"
        f"Bước 2: Duyệt\n\n|Mã|Việc|\n|---|---|\n{rows}"
    )
    monkeypatch.setattr(chunking, "markdown_pages", lambda _: [(1, markdown)])

    chunks, _, _ = await pipeline.ingest_document(
        "d1", "tenant-a", f"{LONG_TITLE}.pdf", pdf(["Nội dung"]), "procedure"
    )

    assert max(count_tokens(c.text) for c in chunks if c.text.startswith("| Mã")) > 430
    assert max(count_tokens(c.text) for c in chunks if "Bước 1" in c.section_path) > 430
    assert all(len(_tokenizer().encode(text).ids) <= 512 for text in recorder.texts)


async def test_embedded_input_fits_512_with_worst_case_header(monkeypatch, recorder):
    title = "Quy chế đào tạo " * 75
    path = " › ".join(["Chương II TỔ CHỨC ĐÀO TẠO " * 16, "Điều 5. Đăng ký học phần " * 16])
    text = truncate_to_tokens("Sinh viên đăng ký học phần. " * 200, 448)
    assert count_tokens(title) >= 300 and count_tokens(path) >= 300 and count_tokens(text) == 448
    chunk = PageChunk(text, "d1", "a.pdf", 1, 0, 1, path)
    monkeypatch.setattr(pipeline, "_extract_chunks", lambda *args: ([chunk], 1, "legal", title))

    await pipeline.ingest_document("d1", "tenant-a", "a.pdf", b"%PDF")

    [embedded] = recorder.texts
    assert len(_tokenizer().encode(embedded).ids) <= 512  # with special tokens, untruncated


async def test_ingest_embeds_header_but_stores_plain_text(recorder):
    chunks, _, _ = await pipeline.ingest_document("d1", "tenant-a", "Quy_che.pdf", LEGAL)

    assert recorder.texts[0].startswith(
        "passage: Quy che › Chương I QUY ĐỊNH CHUNG › Điều 1. Phạm vi điều chỉnh\n"
    )
    assert recorder.texts == [
        f"passage: {build_header('Quy che', c.section_path)}\n{c.text}" for c in chunks
    ]
    assert chunks[0].text.startswith("Chương I")
    assert all("passage:" not in c.text and "Quy che" not in c.text for c in chunks)
    assert [c.text for c in recorder.chunks] == [c.text for c in chunks]
    # FastEmbed's default batch of 256 long passages exhausts memory (~3 GB) on real PDFs.
    assert recorder.batch_sizes == [pipeline.EMBED_BATCH_SIZE] and pipeline.EMBED_BATCH_SIZE <= 16
    assert [(c.page_number, c.page_end, c.chunk_index) for c in chunks] == [
        (1, 1, 0),
        (2, 2, 1),
        (3, 3, 2),
    ]


async def test_ingest_returns_applied_type(recorder):
    assert (await pipeline.ingest_document("d1", "tenant-a", "a.pdf", LEGAL))[2] == "legal"
    result = await pipeline.ingest_document("d1", "tenant-a", "a.pdf", LEGAL, "general")
    assert result[1:] == (3, "general")
