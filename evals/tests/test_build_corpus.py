import importlib.util
import sys

from dataset import ROOT

spec = importlib.util.spec_from_file_location(
    "build_corpus", ROOT / "tools" / "build_corpus.py"
)
build_corpus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_corpus)


def test_print_hashes_does_not_write_corpus(tmp_path, monkeypatch):
    source = tmp_path / "download.pdf"
    source.write_bytes(b"%PDF-1.4 x")
    manifest = {
        "tenants": [
            {
                "tenant_id": "eval-t1",
                "documents": [{"document_id": "t1-d1", "url": "https://x/a.pdf"}],
            }
        ]
    }
    monkeypatch.setattr(build_corpus, "load_manifest", lambda path: manifest)
    monkeypatch.setattr(build_corpus, "fetch", lambda url: source)
    monkeypatch.setattr(
        build_corpus, "pdf_path", lambda d: tmp_path / "out" / f"{d}.pdf"
    )
    monkeypatch.setattr(sys, "argv", ["build_corpus.py", "--print-hashes"])
    build_corpus.main()
    assert not (tmp_path / "out").exists()
