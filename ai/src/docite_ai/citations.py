"""Source numbers in answers.

The prompt numbers the passages and the LLM cites them as [[n]]. Double brackets, because
uploaded papers contain their own [n] references, which must stay text.
"""

import re

# gpt-oss sometimes writes its own 【n】 or 【[n]】 instead.
MARKER = re.compile(r"(?:\[\[|【\[?)(\d+(?:\s*,\s*\d+)*)(?:\]\]|\]?】)")
_MARKER_AND_SPACE = re.compile(r"([^\S\n]*)" + MARKER.pattern)


def number_citations(text: str, count: int) -> tuple[str, list[int]]:
    """Renumber the valid [[n]] in text 1, 2, 3… by first appearance and drop the others.

    count is the number of passages sent. Returns the text and the 0-based passages it cites:
    used[n - 1] is the source of [[n]].
    """
    used: list[int] = []

    def renumber(match: re.Match[str]) -> str:
        cited = dict.fromkeys(int(n) - 1 for n in match[2].split(",") if 1 <= int(n) <= count)
        if not cited:
            return ""
        used.extend(index for index in cited if index not in used)
        return match[1] + "".join(f"[[{used.index(index) + 1}]]" for index in cited)

    return _MARKER_AND_SPACE.sub(renumber, text), used
