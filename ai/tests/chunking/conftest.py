import pymupdf


def pdf(texts: list[str], landscape: bool = False) -> bytes:
    width, height = (842, 595) if landscape else (595, 842)
    document = pymupdf.open()
    for text in texts:
        page = document.new_page(width=width, height=height)
        if text:
            # insert_text's built-in Helvetica has no Vietnamese glyphs; htmlbox embeds a font.
            page.insert_htmlbox(page.rect, text)
    return document.tobytes()
