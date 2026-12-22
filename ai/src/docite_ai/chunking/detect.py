"""Pick a document's chunking type from its pages."""

import re
from statistics import median

from docite_ai.chunking.tables import table_runs
from docite_ai.chunking.text import STEP_LINE, Page
from docite_ai.types import DocType

ARTICLE_LINE = re.compile(r"(?m)^\W{0,3}(?:Điều|ĐIỀU)\s+\d+[a-zđ]?\s*[.:]")
LEGAL_MIN_LINES = 3
LEGAL_MIN_PAGE_SHARE = 0.20
SLIDES_MIN_LANDSCAPE_SHARE = 0.80
SLIDES_MAX_MEDIAN_WORDS = 120
# Eval corpus: step lines on ≤ 5% of pages of t1–t4 and on 67% and 97% of two t5 procedures.
PROCEDURE_MIN_LINES = 3
PROCEDURE_MIN_PAGE_SHARE = 0.20
REPORT_MIN_PAGE_SHARE = 0.40


def detect_doc_type(pages: list[Page]) -> DocType:
    """Return legal, slides, procedure or general; shares and the median count blank pages.

    A general document may still be a report: is_report needs the markdown.
    """
    if not pages:
        return "general"
    articles = [len(ARTICLE_LINE.findall(page.text)) for page in pages]
    article_page_share = sum(n > 0 for n in articles) / len(pages)
    if sum(articles) >= LEGAL_MIN_LINES and article_page_share >= LEGAL_MIN_PAGE_SHARE:
        return "legal"
    landscape_share = sum(page.landscape for page in pages) / len(pages)
    median_words = median(len(page.text.split()) for page in pages)
    if landscape_share >= SLIDES_MIN_LANDSCAPE_SHARE and median_words <= SLIDES_MAX_MEDIAN_WORDS:
        return "slides"
    steps = [len(STEP_LINE.findall(page.text)) for page in pages]
    step_page_share = sum(n > 0 for n in steps) / len(pages)
    if sum(steps) >= PROCEDURE_MIN_LINES and step_page_share >= PROCEDURE_MIN_PAGE_SHARE:
        return "procedure"
    return "general"


def is_report(md_pages: list[tuple[int, str]]) -> bool:
    """Tell whether enough pages hold a table; blank pages count."""
    with_table = sum(bool(table_runs(markdown)) for _, markdown in md_pages)
    return bool(md_pages) and with_table / len(md_pages) >= REPORT_MIN_PAGE_SHARE
