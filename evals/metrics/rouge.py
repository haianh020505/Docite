"""ROUGE-L F1 on Vietnamese syllable tokens (no external dependency)."""

import re
import unicodedata


def tokenize_vi(text: str) -> list[str]:
    """NFC, lowercase, word characters only: Vietnamese words split into syllables."""
    return re.findall(r"\w+", unicodedata.normalize("NFC", text).lower())


def _lcs_length(a: list[str], b: list[str]) -> int:
    previous = [0] * (len(b) + 1)
    for token in a:
        current = [0]
        for j, other in enumerate(b, start=1):
            current.append(
                previous[j - 1] + 1 if token == other else max(previous[j], current[-1])
            )
        previous = current
    return previous[-1]


def rouge_l_f1(candidate: str, reference: str) -> float:
    cand, ref = tokenize_vi(candidate), tokenize_vi(reference)
    if not cand or not ref:
        return 0.0
    lcs = _lcs_length(cand, ref)
    if lcs == 0:
        return 0.0
    precision, recall = lcs / len(cand), lcs / len(ref)
    return 2 * precision * recall / (precision + recall)
