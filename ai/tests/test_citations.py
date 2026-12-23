"""Answer numbers are validated and renumbered in order of first appearance."""

import pytest

from docite_ai.citations import number_citations


@pytest.mark.parametrize(
    "text,expected,used",
    [
        ("A [[3]]. B [[1]]. C [[3]].", "A [[1]]. B [[2]]. C [[1]].", [2, 0]),
        ("A [[1, 3]].", "A [[1]][[2]].", [0, 2]),
        ("A [[2]][[2]].", "A [[1]][[1]].", [1]),
        ("A [[2,2]].", "A [[1]].", [1]),
        ("A [[0]] B [[6]].", "A B.", []),
        ("A [[9, 2]].", "A [[1]].", [1]),
        ("A 【[2]】. B 【3】.", "A [[1]]. B [[2]].", [1, 2]),
        ("Không có số.", "Không có số.", []),
    ],
)
def test_number_citations(text, expected, used):
    assert number_citations(text, 5) == (expected, used)


def test_single_brackets_are_text():
    assert number_citations("Theo [1] và [2, 3].", 5) == ("Theo [1] và [2, 3].", [])
