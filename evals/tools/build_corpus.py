"""Download the eval corpus listed in datasets/manifest.json and build stitched PDFs.

Usage (from evals/):  python tools/build_corpus.py [--print-hashes]

Downloads are cached in .work/downloads/. Every file is checked against the sha256
recorded in the manifest; --print-hashes only prints digests (nothing is written to
datasets/pdfs/), for adding a new source to the manifest.
"""

import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

import fitz

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dataset import ROOT, load_manifest, pdf_path, verify_sha256

DOWNLOADS = ROOT / ".work" / "downloads"


def fetch(url: str) -> Path:
    target = DOWNLOADS / hashlib.sha256(url.encode()).hexdigest()[:16]
    if not target.exists():
        DOWNLOADS.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "docite-eval/0.1"})
        with urllib.request.urlopen(request, timeout=120) as response:
            target.write_bytes(response.read())
    return target


def checked(url: str, expected: str | None) -> Path:
    if not expected:
        raise ValueError(f"{url}: no sha256 in the manifest; run --print-hashes")
    path = fetch(url)
    verify_sha256(path, expected)
    return path


def print_hashes(manifest: dict) -> None:
    for tenant in manifest["tenants"]:
        for document in tenant["documents"]:
            for source in document.get("parts", [document]):
                digest = hashlib.sha256(fetch(source["url"]).read_bytes()).hexdigest()
                print(f"  sha256 {digest}  {source['url']}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--print-hashes", action="store_true")
    args = parser.parse_args()
    manifest = load_manifest(ROOT / "datasets" / "manifest.json")
    if args.print_hashes:
        print_hashes(manifest)
        return
    for tenant in manifest["tenants"]:
        for document in tenant["documents"]:
            target = pdf_path(document["document_id"])
            target.parent.mkdir(parents=True, exist_ok=True)
            if "parts" in document:
                stitched = fitz.open()
                for part in document["parts"]:
                    source = checked(part["url"], part.get("sha256"))
                    first, last = part["pages"]
                    stitched.insert_pdf(
                        fitz.open(source), from_page=first - 1, to_page=last - 1
                    )
                stitched.save(target)
            else:
                source = checked(document["url"], document.get("sha256"))
                target.write_bytes(source.read_bytes())
            pages = fitz.open(target).page_count
            print(f"{tenant['tenant_id']} {document['document_id']}: {pages} pages")


if __name__ == "__main__":
    main()
