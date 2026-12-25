"""Draw every page of the landing page's three documents into one image for its 3D scene.

Usage (from evals/): python tools/render_landing_pages.py

Writes apps/web/src/assets/landing/pages.webp (one cell per page, squeezed to the same shape),
cited-<name>.webp (the two cited pages, large and in the colours of the scene), a -small.webp of
each at half the size for phones, and
apps/web/src/content/landingPages.ts (page counts, grid, landscape pages and the place of the
two cited passages, and of every word that an answer shares with its passage). No Groq call. Needs Pillow.
"""

import json
import re
import sys
from pathlib import Path

import pymupdf
from PIL import Image, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dataset import ROOT, pdf_path

WEB = ROOT.parent / "apps" / "web" / "src"
IMAGE = WEB / "assets" / "landing" / "pages.webp"
# The order is the order of the pages in the scene.
DOCUMENTS = [("law", "t1-d1"), ("procedure", "t5-d1"), ("report", "t6-d2")]
# Page, first and last words of each cited passage (see landingSamples.ts).
CITED = {
    "law": (25, "Điều 34. Tài sản góp vốn", "đó để góp vốn theo quy định"),
    "report": (15, "Tổng số giường bệnh", "Số giường bệnh tư/vạn dân"),
}
CELL = (120, 170)
CITED_WIDTH = 1200
PAPER, INK = (252, 251, 246), (23, 31, 69)  # as in the shader of stage.ts
COLUMNS = 17


def _place(page: pymupdf.Page, first: str, last: str) -> list[float]:
    """The band from the first to the last words, as fractions of the page: x0, y0, x1, y1."""
    top, bottom = page.search_for(first)[0], page.search_for(last)[0]
    words = [
        w
        for w in page.get_text("words")
        if top.y0 - 1 <= w[1] and w[3] <= bottom.y1 + 1
    ]
    band = (
        min(w[0] for w in words) - 4,
        top.y0 - 2,
        max(w[2] for w in words) + 4,
        bottom.y1 + 2,
    )
    size = (page.rect.width, page.rect.height) * 2
    return [round(value / whole, 4) for value, whole in zip(band, size, strict=True)]


def _bare(word: str) -> str:
    return re.sub(r"\W", "", word).lower()


def _answer(name: str) -> list[str]:
    """The words of the recorded answer. HeroSection.tsx splits it in the same way: 6 650 is one word."""
    text = (WEB / "content" / "landingSamples.ts").read_text(encoding="utf-8")
    samples = json.loads(text[text.index("= [") + 2 : text.rindex(";")])
    answer = next(
        s["answer"] for s in samples if s["source"] and s["source"]["book"] == name
    )
    parts = re.split(r"\[\[\d+\]\]", answer)
    return [
        w
        for part in parts
        for w in re.split(r"(?<=\D)\s+|\s+(?=\D)", part)
        if w.strip()
    ]


def _shared_words(page: pymupdf.Page, name: str) -> list[list[float] | None]:
    """For each word of the answer its run and its place on the page (x, y, width, height), or None.

    A run is two or more words, or one number, that follow each other in the passage too.
    """
    top = page.search_for(CITED[name][1])[0].y0 - 1
    bottom = page.search_for(CITED[name][2])[0].y1 + 1
    if name == "report":
        # The passage includes the column names, and the total stands in two columns: keep 2025.
        head = [
            w
            for w in page.get_text("words")
            if w[3] < top + 2 and _bare(w[4]) in ("năm", "2025")
        ]
        column = page.search_for("31/12/2025")[0]
        words = sorted(
            (w for w in head if column.x0 - 25 < w[0] < column.x1 + 25),
            key=lambda w: (w[1], w[0]),
        )
        row = [w for w in page.get_text("words") if abs(w[1] - top) < 8]
        words += [
            w
            for w in row
            if w[0] < column.x0 - 90 or column.x0 - 25 < w[0] < column.x1 + 25
        ]
    else:
        words = [w for w in page.get_text("words") if top <= w[1] and w[3] <= bottom]
    source = [_bare(w[4]) for w in words]
    answer = [_bare(w) for w in _answer(name)]
    places: list[list[float] | None] = [None] * len(answer)
    at = run = 0
    while at < len(answer):
        size, start = max(
            (
                next(
                    (
                        n
                        for n in range(len(answer) - at, 0, -1)
                        if source[i : i + n] == answer[at : at + n]
                    ),
                    0,
                ),
                -i,
            )
            for i in range(len(source))
        )
        if size >= 2 or (size == 1 and answer[at].isdigit() and len(answer[at]) > 2):
            for offset in range(size):
                x0, y0, x1, y1 = words[offset - start][:4]
                box = (
                    x0 / page.rect.width,
                    y0 / page.rect.height,
                    (x1 - x0) / page.rect.width,
                    (y1 - y0) / page.rect.height,
                )
                places[at + offset] = [run, *(round(value, 4) for value in box)]
            at, run = at + size, run + 1
        else:
            at += 1
    return places


def main() -> None:
    cells, documents, landscape = [], [], []
    cited = {}  # written at the end: a failure must not leave new pictures beside old places
    for name, document_id in DOCUMENTS:
        with pymupdf.open(pdf_path(document_id)) as pdf:
            entry = {"name": name, "pages": len(pdf)}
            if name in CITED:
                number, first, last = CITED[name]
                page = pdf[number - 1]
                pixels = page.get_pixmap(dpi=200, colorspace=pymupdf.csGRAY)
                sheet = Image.frombytes(
                    "L", (pixels.width, pixels.height), pixels.samples
                )
                size = (
                    CITED_WIDTH,
                    round(CITED_WIDTH * page.rect.height / page.rect.width),
                )
                sheet = ImageOps.colorize(
                    sheet.resize(size, Image.Resampling.LANCZOS), INK, PAPER
                )
                cited[name] = sheet
                entry["cited"] = {
                    "page": number,
                    "place": _place(page, first, last),
                    "size": size,
                    "words": _shared_words(page, name),
                }
            documents.append(entry)
            for page in pdf:
                if page.rect.width > page.rect.height:
                    landscape.append(len(cells))
                pixels = page.get_pixmap(dpi=110, colorspace=pymupdf.csGRAY)
                sheet = Image.frombytes(
                    "L", (pixels.width, pixels.height), pixels.samples
                )
                cells.append(sheet.resize(CELL, Image.Resampling.LANCZOS))
    rows = -(-len(cells) // COLUMNS)
    atlas = Image.new("L", (CELL[0] * COLUMNS, CELL[1] * rows), 255)
    for index, cell in enumerate(cells):
        atlas.paste(cell, (index % COLUMNS * CELL[0], index // COLUMNS * CELL[1]))
    IMAGE.parent.mkdir(parents=True, exist_ok=True)
    pictures = {"pages": atlas} | {
        f"cited-{name}": sheet for name, sheet in cited.items()
    }
    for name, picture in pictures.items():
        picture.save(
            IMAGE.with_name(f"{name}.webp"),
            quality=52 if name == "pages" else 62,
            method=6,
        )
        # Phones draw the pages small, and handing over a large picture blocks them.
        small = picture.resize(
            (picture.width // 2, picture.height // 2), Image.Resampling.LANCZOS
        )
        small.save(IMAGE.with_name(f"{name}-small.webp"), quality=55, method=6)
    data = {
        "count": len(cells),
        "columns": COLUMNS,
        "rows": rows,
        "landscape": landscape,
        "documents": documents,
    }
    (WEB / "content" / "landingPages.ts").write_text(
        "// Generated by evals/tools/render_landing_pages.py, do not edit.\n"
        f"export const LANDING_PAGES = {json.dumps(data, ensure_ascii=False)} as const;\n",
        encoding="utf-8",
    )
    print(
        f"{len(cells)} pages, {atlas.size[0]}x{atlas.size[1]}, {IMAGE.stat().st_size // 1024} KB"
    )


if __name__ == "__main__":
    main()
