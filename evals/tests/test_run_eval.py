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


def test_tenant_flag_limits_ingest_and_questions(tmp_path, monkeypatch):
    import asyncio
    import json
    from types import SimpleNamespace

    import docite_ai

    from metrics.retrieval import GroundTruth, Question

    ingested = []

    class Pipeline:  # stands in for docite_ai.pipeline: no model, no Chroma
        async def ingest_document(self, document_id, tenant_id, filename, data):
            ingested.append(document_id)

        async def retrieve(self, text, tenant_id, document_ids):
            return []

    monkeypatch.setattr(docite_ai, "pipeline", Pipeline(), raising=False)
    monkeypatch.setattr(run_eval, "pdf_path", lambda d: tmp_path / f"{d}.pdf")
    monkeypatch.setattr(run_eval, "REPORTS_DIR", tmp_path / "reports")
    manifest = {
        "tenants": [
            {"tenant_id": t, "documents": [{"document_id": d}]}
            for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
        ]
    }
    for d in ("t1-d1", "t4-d1"):
        (tmp_path / f"{d}.pdf").write_bytes(b"%PDF")
    questions = [
        Question(f"{d[:2]}-a01", t, "?", "answerable", (GroundTruth(d, (1,)),), "r")
        for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
    ]
    args = SimpleNamespace(
        label="t4-only",
        reuse_index=False,
        limit=None,
        with_generation=False,
        threshold=None,
        tenant=["eval-t4"],
    )

    asyncio.run(run_eval._run(args, manifest, questions, {"t1-d1": 3, "t4-d1": 2}))

    report = json.loads((tmp_path / "reports" / "t4-only.json").read_text("utf-8"))
    assert ingested == ["t4-d1"]
    assert [r["id"] for r in report["records"]] == ["t4-a01"]
    assert list(report["summary"]["per_tenant"]) == ["eval-t4"]


def test_tenant_flag_does_not_open_unselected_pdfs(tmp_path, monkeypatch):
    import sys

    import fitz

    from metrics.retrieval import GroundTruth, Question

    deck = fitz.open()
    deck.new_page()
    deck.save(
        tmp_path / "t4-d1.pdf"
    )  # t1-d1.pdf is missing, as on a clone without data/raw/
    manifest = {
        "tenants": [
            {"tenant_id": t, "documents": [{"document_id": d}]}
            for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
        ]
    }
    questions = [
        Question(f"{d[:2]}-a01", t, "?", "answerable", (GroundTruth(d, (1,)),), "r")
        for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
    ]
    validated, ran = [], []

    def fake_validate(manifest, questions, page_counts):
        validated.append((manifest, questions))
        return []

    async def fake_run(args, manifest, questions, page_counts):
        ran.append((manifest, page_counts))

    monkeypatch.setattr(run_eval, "load_manifest", lambda path: manifest)
    monkeypatch.setattr(run_eval, "load_questions", lambda path: questions)
    monkeypatch.setattr(run_eval, "pdf_path", lambda d: tmp_path / f"{d}.pdf")
    monkeypatch.setattr(run_eval, "validate", fake_validate)
    monkeypatch.setattr(run_eval, "_run", fake_run)
    monkeypatch.setattr(run_eval, "WORK_ROOT", tmp_path / "work")
    monkeypatch.setenv(
        "CHROMA_DIR", "unused"
    )  # main() sets it; restored after the test
    monkeypatch.setattr(
        sys, "argv", ["run_eval.py", "--label", "x", "--tenant", "eval-t4"]
    )

    run_eval.main()

    [(checked, checked_questions)] = validated
    assert [t["tenant_id"] for t in checked["tenants"]] == ["eval-t4"]
    assert [q.id for q in checked_questions] == ["t4-a01"]
    [(full, page_counts)] = ran
    assert full is manifest  # the leak probe still sees every corpus document
    assert page_counts == {"t4-d1": 1}
