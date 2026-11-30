from compare import render_comparison


def report(**overall):
    summary = {"recall_at_5": 0.6, "cross_tenant_leaks": 0, **overall}
    return {"config": {"label": "x"}, "summary": {"overall": summary, "per_tenant": {}}}


def test_render_comparison_shows_delta():
    text = render_comparison(report(), report(recall_at_5=0.72))
    assert "| Recall@5 | 0.600 | 0.720 | +0.120 |" in text
    assert "LEAK" not in text
    assert "LEAK" in render_comparison(report(), report(cross_tenant_leaks=1))
