# evals/datasets — Eval corpus and questions

**Belongs here:** `manifest.json` (public, openly licensed sources with SHA-256), `questions.jsonl`
(hand-written questions, ground-truth pages and reference answers).
**Must NOT go here:** real tenant documents, customer data or PII. The PDFs themselves are not
committed: `python tools/build_corpus.py` (from `evals/`) downloads them into `datasets/pdfs/`
(git-ignored) and verifies every checksum.

Tenants `eval-t1..3` simulate three unrelated organizations. Each has three single documents
with different layouts (legal articles or forms, prose report, handbook) and one stitched
document (`t<N>-mix`) built from page ranges of two sources. Page numbers are 1-based PDF indexes.

Tenant `eval-t4` (`"profile": "slides"`) holds three landscape slide decks of one Android course
(Vietnamese body text), licensed to the project owner for this use only and never redistributed.
They are `path` sources: `build_corpus.py` copies them from the git-ignored `data/raw/` after the
SHA-256 check, so this tenant builds only where the decks exist. The slides profile needs at least
two decks of 20+ pages, no stitched document, and 14 answerable / 3 confusable / 3 no-answer questions.

## Sources

| document_id | Title | Source | License | Pages | Lang |
|---|---|---|---|---|---|
| t1-d1 | Luật Doanh nghiệp 59/2020/QH14 (Công báo 713+714) | [legalzone.vn](https://legalzone.vn/wp-content/uploads/legal-sources/enterprise-exit/luat-doanh-nghiep-59-2020-qh14.pdf) | Legal normative text, IP Law Art. 15 | 188 | vi |
| t1-d2 | Việt Nam 2035 (World Bank & Bộ KH-ĐT, 2016) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/b4c0a0e4-41de-55a9-aa86-b807dc708882/content) | CC BY 3.0 IGO | 168 | vi |
| t1-d3 | Ten Steps to a Results-Based M&E System (2004) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/f87d81cf-54e9-5a35-ab9e-dc24fc61f85a/content) | CC BY 3.0 IGO | 268 | en |
| t1-mix | Ô nhiễm nông nghiệp VN: tóm tắt (tr. 1–40) + chăn nuôi (tr. 1–56) | [summary](https://openknowledge.worldbank.org/server/api/core/bitstreams/78826ec7-4035-5f9a-b6aa-29b920846778/content), [livestock](https://openknowledge.worldbank.org/server/api/core/bitstreams/26543b80-b2b3-5531-8c41-1f1ad4fc5bfd/content) | CC BY 3.0 IGO | 96 | vi |
| t2-d1 | Luật sửa đổi, bổ sung Bộ luật Hình sự 12/2017/QH14 | [FAOLEX](https://faolex.fao.org/docs/pdf/vie212779V.pdf) | Legal normative text, IP Law Art. 15 | 107 | vi |
| t2-d2 | Đô thị hoá Việt Nam tại ngã rẽ (World Bank, 2020) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/b3232021-f177-4ffe-9dc2-bce9536f96c7/content) | CC BY 3.0 IGO | 172 | vi |
| t2-d3 | The Art of Knowledge Exchange (2nd ed.) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/9545d770-6930-5c20-ab45-b5ac55b35063/content) | CC BY 3.0 IGO | 180 | en |
| t2-mix | EVFTA (tr. 1–45) + Không còn thời gian để lãng phí — nhựa (tr. 1–45) | [EVFTA](https://openknowledge.worldbank.org/server/api/core/bitstreams/aa397496-2188-55cc-a72d-1cba92ac0971/content), [plastics](https://openknowledge.worldbank.org/server/api/core/bitstreams/ac509311-1b0f-5e41-8205-b00cdff46ded/content) | CC BY 3.0 IGO | 90 | vi |
| t3-d1 | Sổ tay An toàn thực phẩm (World Bank, 2020) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/3beb45b4-38c1-58af-a6d8-d6b4925371dc/content) | CC BY 3.0 IGO | 424 | vi |
| t3-d2 | Thu hẹp khoảng cách quản lý chất thải rắn (World Bank, 2021) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/bbbca4db-0e1f-5bb6-9600-d7255c1a8cf2/content) | CC BY 3.0 IGO | 206 | vi |
| t3-d3 | Enterprising Women (World Bank, 2022) | [World Bank OKR](https://openknowledge.worldbank.org/server/api/core/bitstreams/105101b5-0dbe-56eb-bbfb-4275bff3cd6a/content) | CC BY 3.0 IGO | 184 | en |
| t3-mix | Ô nhiễm nông nghiệp VN: trồng trọt (tr. 1–50) + thuỷ sản (tr. 1–44) | [crops](https://openknowledge.worldbank.org/server/api/core/bitstreams/9cbd7fc5-8f64-53dd-8319-930013081ee8/content), [aquaculture](https://openknowledge.worldbank.org/server/api/core/bitstreams/03ff9c19-4a10-566e-aae4-1f42c6eb0412/content) | CC BY 3.0 IGO | 94 | vi |
| t4-d1 | Slides: Unit 1 – First App | local `data/raw/`, not redistributed | Licensed to the project owner | 64 | vi |
| t4-d2 | Slides: Unit 2 – Xây dựng giao diện ứng dụng | local `data/raw/`, not redistributed | Licensed to the project owner | 48 | vi |
| t4-d3 | Slides: Unit 3 – Display lists and use Material Design | local `data/raw/`, not redistributed | Licensed to the project owner | 69 | vi |

Attribution: World Bank documents © International Bank for Reconstruction and Development / The
World Bank, licensed under CC BY 3.0 IGO; used unmodified except for page-range stitching.
