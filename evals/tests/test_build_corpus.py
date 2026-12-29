import hashlib
import importlib.util
import sys
from types import SimpleNamespace

import pytest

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


def _path_source_corpus(tmp_path, monkeypatch, sha256):
    deck = tmp_path / "repo" / "data" / "raw" / "deck.pdf"
    deck.parent.mkdir(parents=True)
    deck.write_bytes(b"%PDF-1.4 deck")
    manifest = {
        "tenants": [
            {
                "tenant_id": "eval-t4",
                "documents": [
                    {
                        "document_id": "t4-d1",
                        "path": "data/raw/deck.pdf",
                        "sha256": sha256,
                    }
                ],
            }
        ]
    }

    def never_fetch(url):
        raise AssertionError(f"a path source must not be fetched: {url}")

    out = tmp_path / "out" / "t4-d1.pdf"
    monkeypatch.setattr(build_corpus, "REPO_ROOT", tmp_path / "repo")
    monkeypatch.setattr(build_corpus, "load_manifest", lambda path: manifest)
    monkeypatch.setattr(build_corpus, "fetch", never_fetch)
    monkeypatch.setattr(build_corpus, "pdf_path", lambda d: out)
    monkeypatch.setattr(
        build_corpus.fitz, "open", lambda path: SimpleNamespace(page_count=1)
    )
    monkeypatch.setattr(sys, "argv", ["build_corpus.py"])
    return out


def test_path_source_is_copied_after_sha256_check(tmp_path, monkeypatch):
    digest = hashlib.sha256(b"%PDF-1.4 deck").hexdigest()
    out = _path_source_corpus(tmp_path, monkeypatch, digest)
    build_corpus.main()
    assert out.read_bytes() == b"%PDF-1.4 deck"


def test_path_source_with_wrong_sha256_fails(tmp_path, monkeypatch):
    out = _path_source_corpus(tmp_path, monkeypatch, "0" * 64)
    with pytest.raises(ValueError, match="deck.pdf"):
        build_corpus.main()
    assert not out.exists()


def test_missing_local_source_is_skipped_and_the_rest_is_built(
    tmp_path, monkeypatch, capsys
):
    digest = hashlib.sha256(b"%PDF-1.4 deck").hexdigest()
    out = _path_source_corpus(tmp_path, monkeypatch, digest)
    documents = build_corpus.load_manifest(None)["tenants"][0]["documents"]
    documents.insert(
        0, {"document_id": "t4-d0", "path": "data/raw/absent.pdf", "sha256": "0" * 64}
    )

    build_corpus.main()

    assert out.read_bytes() == b"%PDF-1.4 deck"
    printed = capsys.readouterr().out
    assert "t4-d0: skipped, data/raw/absent.pdf is not in the repository" in printed
