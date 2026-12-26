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
    assert result == (None, None, True, None)


def test_generate_scores_text_without_markers():
    import asyncio
    from types import SimpleNamespace

    def generate(text):
        class Pipeline:
            async def answer_question(self, *args):
                return SimpleNamespace(text=text, has_source=True)

        question = SimpleNamespace(
            text="?", tenant_id="t", reference_answer="Đáp án đúng"
        )
        return asyncio.run(run_eval._generate(Pipeline(), question, ["d"]))

    text, score, failed, _ = generate("Đáp án [[1]].")
    assert (text, failed) == ("Đáp án [[1]].", False)
    assert score == generate("Đáp án.")[1]


def test_generate_reports_not_found():
    import asyncio
    from types import SimpleNamespace

    def generate(has_source, reference_answer):
        class Pipeline:
            async def answer_question(self, *args):
                return SimpleNamespace(text="Đáp án", has_source=has_source)

        question = SimpleNamespace(
            text="?", tenant_id="t", reference_answer=reference_answer
        )
        return asyncio.run(run_eval._generate(Pipeline(), question, ["d"]))

    assert generate(True, "Đáp án") == ("Đáp án", 1.0, False, False)
    assert generate(False, "Đáp án") == ("Đáp án", 0.0, False, True)
    # A no_answer question has no reference answer to score against.
    assert generate(True, None) == ("Đáp án", None, False, False)
    assert generate(False, None) == ("Đáp án", None, False, True)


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


def _sweep_module():
    import importlib.util

    from dataset import ROOT

    spec = importlib.util.spec_from_file_location(
        "threshold_sweep", ROOT / "tools" / "threshold_sweep.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_sweep_refuses_on_best_score():
    from metrics.retrieval import GroundTruth, Question

    sweep_module = _sweep_module()
    # Reports written before chunker 2 store [document_id, page, score].
    records = [
        {"id": "a", "hits": [["d1", 9, 0.8], ["d1", 3, 0.6]]},
        {"id": "n", "hits": [["d1", 1, 0.7]]},
    ]
    questions = {
        "a": Question("a", "t", "?", "answerable", (GroundTruth("d1", (3,)),), "r"),
        "n": Question("n", "t", "?", "no_answer", ()),
    }
    low, high = sweep_module.sweep(records, questions, [0.75, 0.85])
    # The passage scored 0.6 is on the right page and stays: only the best score refuses.
    assert (low["threshold"], low["recall_at_5"]) == (0.75, 1.0)
    assert (low["no_source_accuracy"], low["false_refusal_rate"]) == (1.0, 0.0)
    assert (high["recall_at_5"], high["false_refusal_rate"]) == (0.0, 1.0)

    # retrieve() never refuses a question of several clauses.
    questions["a"] = Question(
        "a", "t", "Chào bạn, x?", "answerable", questions["a"].answers, "r"
    )
    [row] = sweep_module.sweep(records, questions, [0.85])
    assert row["false_refusal_rate"] == 0.0


def test_sweep_ignores_holdout_questions():
    from metrics.retrieval import GroundTruth, Question

    truth = (GroundTruth("d1", (3,)),)
    questions = {
        "a": Question("a", "t", "?", "answerable", truth, "r"),
        "h": Question("h", "t", "?", "answerable", truth, "r", split="holdout"),
    }
    records = [
        {"id": "a", "hits": [["d1", 3, 3, 0.9]]},
        {"id": "h", "hits": [["d1", 3, 3, 0.1]]},
    ]
    # Counting "h" would give 0.5 and let the threshold be tuned on the held-out set.
    [row] = _sweep_module().sweep(records, questions, [0.5])
    assert row["false_refusal_rate"] == 0.0


def test_tenant_flag_limits_ingest_and_questions(tmp_path, monkeypatch):
    import asyncio
    import json
    from types import SimpleNamespace

    import docite_ai

    from metrics.retrieval import GroundTruth, Question

    ingested, asked = [], []

    class Pipeline:  # stands in for docite_ai.pipeline: no model, no Chroma
        async def ingest_document(
            self, document_id, tenant_id, filename, data, doc_type=None
        ):
            ingested.append(document_id)
            return [], 0, "general"

        async def retrieve(self, text, tenant_id, document_ids):
            asked.append((tenant_id, text))
            return []

    monkeypatch.setattr(docite_ai, "pipeline", Pipeline(), raising=False)
    monkeypatch.setattr(run_eval, "pdf_path", lambda d: tmp_path / f"{d}.pdf")
    monkeypatch.setattr(run_eval, "REPORTS_DIR", tmp_path / "reports")
    manifest = {
        "tenants": [
            {"tenant_id": t, "documents": [{"document_id": d, "filename": f"{d}.pdf"}]}
            for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
        ]
    }
    for d in ("t1-d1", "t4-d1"):
        (tmp_path / f"{d}.pdf").write_bytes(b"%PDF")
    questions = [
        Question(f"{d[:2]}-a01", t, f"{d}?", "answerable", (GroundTruth(d, (1,)),), "r")
        for t, d in (("eval-t1", "t1-d1"), ("eval-t4", "t4-d1"))
    ]
    args = SimpleNamespace(
        label="t4-only",
        reuse_index=False,
        limit=None,
        with_generation=False,
        threshold=None,
        tenant=["eval-t4"],
        kind=None,
        split=None,
        general_max_tokens=None,
        table_target_tokens=None,
        doc_type=None,
        unaccented=False,
    )

    asyncio.run(run_eval._run(args, manifest, questions, {"t1-d1": 3, "t4-d1": 2}))

    report = json.loads((tmp_path / "reports" / "t4-only.json").read_text("utf-8"))
    assert ingested == ["t4-d1"]
    assert [r["id"] for r in report["records"]] == ["t4-a01"]
    assert list(report["summary"]["per_tenant"]) == ["eval-t4"]

    # A tenant's first search builds its BM25 index, so each one is searched before the timed
    # questions, with a real question: one below the refusal threshold never reaches BM25.
    asked.clear()
    args.tenant = None
    asyncio.run(run_eval._run(args, manifest, questions, {"t1-d1": 3, "t4-d1": 2}))
    assert asked[:2] == [("eval-t1", "t1-d1?"), ("eval-t4", "t4-d1?")]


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


class _Pipeline:  # stands in for docite_ai.pipeline: no model, no Chroma
    def __init__(self, hits=()):
        self.hits = list(hits)
        self.ingested = []  # (filename, general_max_tokens at ingest time)
        self.doc_types = []
        self.asked = []

    async def ingest_document(
        self, document_id, tenant_id, filename, data, doc_type=None
    ):
        from docite_ai.config import AI_CONFIG

        self.ingested.append((filename, AI_CONFIG.general_max_tokens))
        self.doc_types.append(doc_type)
        return ["chunk"] * 3, 9, "legal"

    async def retrieve(self, text, tenant_id, document_ids):
        self.asked.append(text)
        return self.hits

    async def list_document_vector_ids(self, tenant_id):
        return set()


def _chunk(document_id="t1-d1", text="", section_path="", page_number=1, page_end=1):
    from docite_ai.types import PageChunk

    return PageChunk(text, document_id, "a.pdf", page_number, 0, page_end, section_path)


def _question():
    from metrics.retrieval import GroundTruth, Question

    return Question(
        "t1-a01", "eval-t1", "?", "answerable", (GroundTruth("t1-d1", (4,)),), "r"
    )


def _run_one_document(tmp_path, monkeypatch, pipeline, question=None, **overrides):
    """Run _run on one eval-t1 document with a fake pipeline; return the JSON report."""
    import asyncio
    import json
    from types import SimpleNamespace

    import docite_ai
    from docite_ai.config import AI_CONFIG

    # _run sets these on the shared config; monkeypatch restores them after the test.
    for key in ("general_max_tokens", "table_target_tokens"):
        monkeypatch.setattr(AI_CONFIG, key, getattr(AI_CONFIG, key))
    monkeypatch.setattr(docite_ai, "pipeline", pipeline, raising=False)
    monkeypatch.setattr(run_eval, "pdf_path", lambda d: tmp_path / f"{d}.pdf")
    monkeypatch.setattr(run_eval, "REPORTS_DIR", tmp_path / "reports")
    (tmp_path / "t1-d1.pdf").write_bytes(b"%PDF")
    manifest = {
        "tenants": [
            {
                "tenant_id": "eval-t1",
                "documents": [
                    {"document_id": "t1-d1", "filename": "luat-doanh-nghiep-2020.pdf"}
                ],
            }
        ]
    }
    args = {
        "label": "x",
        "reuse_index": False,
        "limit": None,
        "with_generation": False,
        "threshold": None,
        "tenant": None,
        "kind": None,
        "split": None,
        "general_max_tokens": None,
        "table_target_tokens": None,
        "doc_type": None,
        "unaccented": False,
        **overrides,
    }
    asyncio.run(
        run_eval._run(
            SimpleNamespace(**args),
            manifest,
            [question or _question()],
            {"t1-d1": 9},
        )
    )
    return json.loads((tmp_path / "reports" / "x.json").read_text("utf-8"))


def test_hits_use_page_end(tmp_path, monkeypatch):
    from types import SimpleNamespace

    spanning = SimpleNamespace(chunk=_chunk(page_number=3, page_end=5), score=0.9)
    report = _run_one_document(tmp_path, monkeypatch, _Pipeline([spanning]))

    [record] = report["records"]
    assert record["hits"] == [["t1-d1", 3, 5, 0.9]]
    assert record["first_relevant_rank"] == 1  # ground-truth page 4 lies in 3..5
    [row] = _sweep_module().sweep(report["records"], {"t1-a01": _question()}, [0.5])
    assert row["recall_at_5"] == 1.0


def test_unaccented_flag_strips_questions(tmp_path, monkeypatch):
    from dataclasses import replace

    pipeline = _Pipeline()
    question = replace(_question(), text="Thời hạn")
    report = _run_one_document(
        tmp_path, monkeypatch, pipeline, question, unaccented=True
    )

    assert set(pipeline.asked) == {"Thoi han"}
    assert report["config"]["unaccented"] is True


def test_ingest_uses_manifest_filename(tmp_path, monkeypatch):
    pipeline = _Pipeline()
    _run_one_document(tmp_path, monkeypatch, pipeline)
    assert [filename for filename, _ in pipeline.ingested] == [
        "luat-doanh-nghiep-2020.pdf"
    ]


def test_general_max_tokens_flag_reaches_config_and_report(tmp_path, monkeypatch):
    import sys

    import pytest
    from docite_ai.config import AIConfig

    # The flag value must differ from the default, or the test passes without the flag.
    assert AIConfig.model_fields["general_max_tokens"].default != 448
    pipeline = _Pipeline()
    report = _run_one_document(tmp_path, monkeypatch, pipeline, general_max_tokens=448)

    assert [size for _, size in pipeline.ingested] == [448]  # set before ingest
    assert report["config"]["general_max_tokens"] == 448
    markdown = (tmp_path / "reports" / "x.md").read_text("utf-8")
    assert "| general_max_tokens | 448 |" in markdown

    # Above 448 a chunk plus prefix and header no longer fits e5's 512 tokens.
    monkeypatch.setattr(
        sys, "argv", ["run_eval.py", "--label", "x", "--general-max-tokens", "512"]
    )
    # Without the check main() would go on to a real run; stop it before that.
    monkeypatch.setattr(
        run_eval, "load_manifest", lambda path: pytest.fail("512 was accepted")
    )
    with pytest.raises(SystemExit, match="448"):
        run_eval.main()


def test_reuse_index_refuses_another_general_size(tmp_path, monkeypatch):
    import pytest

    _run_one_document(tmp_path, monkeypatch, _Pipeline(), general_max_tokens=256)

    with pytest.raises(SystemExit, match="general_max_tokens"):
        _run_one_document(
            tmp_path, monkeypatch, _Pipeline(), reuse_index=True, general_max_tokens=448
        )
    pipeline = _Pipeline()
    _run_one_document(
        tmp_path, monkeypatch, pipeline, reuse_index=True, general_max_tokens=256
    )
    assert pipeline.ingested == [("luat-doanh-nghiep-2020.pdf", 256)]


def test_ingest_records_chunk_method(tmp_path, monkeypatch):
    report = _run_one_document(tmp_path, monkeypatch, _Pipeline())
    [record] = report["ingest"]["documents"]
    assert (record["chunk_method"], record["chunks"]) == ("legal", 3)


def test_doc_type_flag_reaches_ingest_and_config(tmp_path, monkeypatch):
    pipeline = _Pipeline()
    report = _run_one_document(tmp_path, monkeypatch, pipeline, doc_type="general")
    assert pipeline.doc_types == ["general"]
    assert report["config"]["doc_type"] == "general"


def test_kind_flag_limits_questions(tmp_path, monkeypatch, capsys):
    import sys
    from types import SimpleNamespace

    import pytest

    from metrics.retrieval import Question

    class Pipeline(_Pipeline):
        async def answer_question(self, *args):
            return SimpleNamespace(text="Không có", has_source=False)

    no_answer = Question("t1-n01", "eval-t1", "?", "no_answer", ())

    def run(question, kind):
        return _run_one_document(
            tmp_path,
            monkeypatch,
            Pipeline(),
            question,
            kind=kind,
            with_generation=True,
        )

    report = run(no_answer, ["no_answer"])
    [record] = report["records"]
    assert (record["answer"], record["said_not_found"]) == ("Không có", True)
    assert report["summary"]["overall"]["not_found_accuracy"] == 1.0
    markdown = (tmp_path / "reports" / "x.md").read_text("utf-8")
    assert "| Not-found accuracy (answers) | 1.000 |" in markdown
    assert "| False not-found rate (answers) | n/a |" in markdown

    assert len(run(no_answer, None)["records"]) == 1
    assert run(_question(), ["no_answer"])["records"] == []

    monkeypatch.setattr(sys, "argv", ["run_eval.py", "--label", "x", "--kind", "typo"])
    monkeypatch.setattr(
        run_eval, "load_manifest", lambda path: pytest.fail("typo was accepted")
    )
    with pytest.raises(SystemExit):
        run_eval.main()
    assert "invalid choice: 'typo'" in capsys.readouterr().err


def test_split_flag_limits_questions(tmp_path, monkeypatch):
    from dataclasses import replace

    held_out = replace(_question(), split="holdout")

    def run(split):
        return _run_one_document(
            tmp_path, monkeypatch, _Pipeline(), held_out, split=split
        )

    assert run("tune")["records"] == []
    assert len(run(None)["records"]) == 1
    report = run("holdout")
    assert len(report["records"]) == 1
    assert report["config"]["split"] == "holdout"


def test_complete_uses_section_path_and_top_5_of_the_right_document(
    tmp_path, monkeypatch
):
    import dataclasses
    from types import SimpleNamespace

    question = dataclasses.replace(_question(), must_contain=("Hoàn tiền", "gọi khách"))
    whole = _chunk(text="Bước 4: Gọi khách", section_path="Hoàn tiền › Bước 4")
    other = _chunk("t2-d1", "Gọi khách", "Hoàn tiền")
    filler = _chunk(text="Gọi khách")  # the text alone lacks the procedure name

    def complete(*chunks, **overrides):
        hits = [SimpleNamespace(chunk=chunk, score=0.9) for chunk in chunks]
        report = _run_one_document(
            tmp_path, monkeypatch, _Pipeline(hits), **{"question": question} | overrides
        )
        [record] = report["records"]
        return record["complete"], report["summary"]["overall"]["context_completeness"]

    assert complete(*[filler] * 4, whole) == (True, 1.0)
    assert complete(*[filler] * 5, whole) == (False, 0.0)  # sixth hit
    assert complete(other) == (False, 0.0)  # another document
    assert complete(whole, question=None) == (None, None)  # no must_contain

    # A heading that says "Quyết toán" does not name the column of a value.
    column = dataclasses.replace(
        _question(), must_contain=("3.876", "Quyết toán"), column_name="Quyết toán"
    )
    unnamed = _chunk(text="| Thu | 3.876 |", section_path="Quyết toán 2025")
    named = _chunk(text="| Mục | Quyết toán |\n| Thu | 3.876 |")
    assert complete(unnamed, question=column) == (False, 0.0)
    assert complete(unnamed, named, question=column) == (True, 1.0)


def test_reuse_index_refuses_another_doc_type(tmp_path, monkeypatch):
    import pytest

    _run_one_document(tmp_path, monkeypatch, _Pipeline(), doc_type="general")
    with pytest.raises(SystemExit, match="doc_type"):
        _run_one_document(tmp_path, monkeypatch, _Pipeline(), reuse_index=True)
    pipeline = _Pipeline()
    _run_one_document(
        tmp_path, monkeypatch, pipeline, reuse_index=True, doc_type="general"
    )
    assert pipeline.doc_types == ["general"]


def test_table_target_flag_reaches_config_and_guards_reuse(tmp_path, monkeypatch):
    import sys

    import pytest

    report = _run_one_document(
        tmp_path, monkeypatch, _Pipeline(), table_target_tokens=128
    )
    assert report["config"]["table_target_tokens"] == 128
    with pytest.raises(SystemExit, match="table_target_tokens"):
        _run_one_document(
            tmp_path,
            monkeypatch,
            _Pipeline(),
            reuse_index=True,
            table_target_tokens=448,
        )

    monkeypatch.setattr(
        sys, "argv", ["run_eval.py", "--label", "x", "--table-target-tokens", "512"]
    )
    # Without the check main() would go on to a real run; stop it before that.
    monkeypatch.setattr(
        run_eval, "load_manifest", lambda path: pytest.fail("512 was accepted")
    )
    with pytest.raises(SystemExit, match="--table-target-tokens must be 1..448"):
        run_eval.main()
