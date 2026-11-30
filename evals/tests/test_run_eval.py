import run_eval


def test_prepare_chroma_dir_resets_unless_reused(tmp_path, monkeypatch):
    monkeypatch.setattr(run_eval, "WORK_ROOT", tmp_path)
    directory = run_eval.prepare_chroma_dir("baseline", reuse=False)
    (directory / "leftover.bin").write_text("x")

    kept = run_eval.prepare_chroma_dir("baseline", reuse=True)
    assert (kept / "leftover.bin").exists()

    reset = run_eval.prepare_chroma_dir("baseline", reuse=False)
    assert reset.is_dir()
    assert not (reset / "leftover.bin").exists()


def _summary(**overrides):
    summary = {
        "n_questions": 4,
        "recall_at_5": 0.5,
        "mrr": 0.4,
        "wrong_document_rate": 0.05,
        "wrong_document_rate_confusable": 0.10,
        "no_source_accuracy": 1.0,
        "false_refusal_rate": 0.0,
        "cross_tenant_leaks": 0,
        "latency_p50_ms": 10.0,
        "latency_p95_ms": 20.0,
        "rouge_l_f1": None,
    }
    summary.update(overrides)
    return summary


def _render(**overrides):
    return run_eval.render_report(
        "t", {"embedding_model": "m"}, _summary(**overrides), {}, 1.0
    )


def test_render_report_flags_d4_trigger():
    assert "D4 trigger: FIRED" in _render(wrong_document_rate=0.12)
    assert "D4 trigger: FIRED" in _render(
        wrong_document_rate=0.05, wrong_document_rate_confusable=0.25
    )
    not_fired = _render(wrong_document_rate=0.05, wrong_document_rate_confusable=0.10)
    assert "D4 trigger: not fired" in not_fired
    assert "LEAK" not in not_fired
    assert "LEAK" in _render(cross_tenant_leaks=1)


def test_generate_marks_api_error_as_failed_instead_of_raising():
    import asyncio
    from types import SimpleNamespace

    import groq
    import httpx

    class Pipeline:
        async def answer_question(self, *args):
            raise groq.APIConnectionError(request=httpx.Request("POST", "http://x"))

    question = SimpleNamespace(text="?", tenant_id="t", reference_answer="r")
    result = asyncio.run(run_eval._generate(Pipeline(), question, ["d"]))
    assert result == (None, None, True)


def test_cross_tenant_probe_searches_every_corpus_document():
    import asyncio
    from types import SimpleNamespace

    class UnfilteredPipeline:  # behaves like a store whose tenant filter was removed
        async def retrieve(self, text, tenant_id, document_ids):
            return [
                SimpleNamespace(chunk=SimpleNamespace(document_id=d))
                for d in document_ids
            ]

    leaks = asyncio.run(
        run_eval.cross_tenant_probe(
            UnfilteredPipeline(), "q", "eval-t1", ["t1-d1"], ["t1-d1", "t2-d1", "t3-d1"]
        )
    )
    assert leaks == 2


def test_sweep_filters_hits_by_threshold():
    import importlib.util

    from dataset import ROOT
    from metrics.retrieval import GroundTruth, Question

    spec = importlib.util.spec_from_file_location(
        "threshold_sweep", ROOT / "tools" / "threshold_sweep.py"
    )
    sweep_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sweep_module)

    records = [
        {"id": "a", "hits": [["d1", 3, 0.8], ["d1", 9, 0.6]]},
        {"id": "n", "hits": [["d1", 1, 0.7]]},
    ]
    questions = {
        "a": Question("a", "t", "?", "answerable", (GroundTruth("d1", (3,)),), "r"),
        "n": Question("n", "t", "?", "no_answer", ()),
    }
    low, high = sweep_module.sweep(records, questions, [0.75, 0.85])
    assert (low["threshold"], low["recall_at_5"]) == (0.75, 1.0)
    assert (low["no_source_accuracy"], low["false_refusal_rate"]) == (1.0, 0.0)
    assert (high["recall_at_5"], high["false_refusal_rate"]) == (0.0, 1.0)
