# Báo cáo Phase 0 — Eval harness và baseline

Cập nhật: 2026-11-21

## Mục tiêu

- Dựng bộ đo chất lượng offline (`evals/`) cho pipeline AI, theo spec
  `docs/superpowers/specs/2026-11-12-adaptive-chunking-design.md` §8.
- Đo baseline của pipeline hiện tại (MiniLM, cửa sổ 105 từ, chỉ dense) trước mọi thay đổi ở Phase 1–3.
- Chốt kết luận D4: có cần mở lại phương án retrieval hai tầng (định tuyến theo tài liệu) hay không.

## Implementation

- `ai/`: tách `retrieve()` khỏi `answer_question()`, để eval đo retrieval mà không gọi LLM.
- `evals/metrics/`: hàm thuần cho Recall@5, MRR, wrong-document rate (tổng và câu confusable),
  no-source accuracy, false refusal rate, cross-tenant leaks, latency p50/p95, ROUGE-L F1
  (theo âm tiết tiếng Việt).
- `evals/dataset.py`, `datasets/manifest.json` (URL + SHA-256), `tools/build_corpus.py`
  (tải và kiểm checksum), `tools/sample_pages.py`.
- `datasets/questions.jsonl`: 120 câu viết tay. Mỗi tenant có 24 answerable, 8 confusable và
  8 no_answer, kèm tài liệu/trang đáp án và câu trả lời mẫu.
- `run_eval.py`: ingest vào một Chroma riêng cho mỗi nhãn (`.work/chroma/<label>`), retrieve,
  tính điểm, ghi `reports/<label>.{json,md}`. Có `--reuse-index` và `--with-generation`.
- Model sinh câu trả lời đổi sang `openai/gpt-oss-120b`, vì Groq đã gỡ `llama-3.3-70b-versatile`
  (dòng LLM trong DECISIONS).

## Corpus

| Tenant | Tài liệu (số trang, ngôn ngữ) | Tổng trang |
|---|---|---|
| eval-t1 | Luật Doanh nghiệp 2020 (188, vi, văn bản có 2 bản trong cùng PDF) · Việt Nam 2035 (168, vi) · Ten Steps to a Results-Based M&E System (268, en) · PDF ghép ô nhiễm nông nghiệp (96, vi) | 720 |
| eval-t2 | Luật sửa đổi Bộ luật Hình sự 2017 (107, vi) · Đô thị hóa Việt Nam (172, vi) · The Art of Knowledge Exchange (180, en) · PDF ghép thương mại và nhựa (90, vi) | 549 |
| eval-t3 | Sổ tay an toàn thực phẩm (424, vi) · Quản lý chất thải rắn (206, vi) · Enterprising Women (184, en) · PDF ghép trồng trọt và thủy sản (94, vi) | 908 |

Có 12 tài liệu với tổng 2.177 trang. Giấy phép: văn bản quy phạm pháp luật Việt Nam (không thuộc đối
tượng bảo hộ, Luật SHTT Điều 15) và tài liệu World Bank CC BY 3.0 IGO. PDF không được commit;
`build_corpus.py` tải và kiểm SHA-256.

## Kết quả baseline

Lần chạy: `run_eval.py --label baseline --reuse-index --with-generation`, sinh câu trả lời bằng
`openai/gpt-oss-120b`. Không có lần gọi nào bị lỗi rate limit.

| Chỉ số | Tổng | eval-t1 | eval-t2 | eval-t3 |
|---|---|---|---|---|
| Recall@5 | 0.760 | 0.781 | 0.719 | 0.781 |
| MRR | 0.682 | 0.690 | 0.666 | 0.689 |
| Wrong-document rate | 0.031 | 0.031 | 0.062 | 0.000 |
| Wrong-document rate (confusable) | 0.125 | 0.125 | 0.250 | 0.000 |
| No-source accuracy | 0.000 | 0.000 | 0.000 | 0.000 |
| False refusal rate | 0.000 | 0.000 | 0.000 | 0.000 |
| Cross-tenant leaks | 0 | 0 | 0 | 0 |
| ROUGE-L F1 | 0.297 | 0.344 | 0.276 | 0.272 |

Latency retrieval (lần chạy chỉ retrieval `baseline-retrieval`, không xen kẽ lời gọi Groq):
p50 77 ms, p95 115 ms tổng (t1 71/97, t2 68/87, t3 96/135 ms). Các chỉ số retrieval của lần chạy
này trùng khớp với lần chạy có sinh câu trả lời. Latency trong `baseline.json` (p95 439 ms) bị
nhiễu do chạy xen kẽ với lời gọi Groq, nên không dùng để so sánh.

Ingest: 45,1 giây / 100 trang (lần chạy `smoke`, cùng cấu hình; 2.177 trang mất khoảng 16 phút).

Theo loại câu: answerable Recall@5 0.764 / ROUGE-L 0.309; confusable Recall@5 0.750 / ROUGE-L 0.263.

### Kết luận D4

**Không kích hoạt.** Wrong-document rate tổng là 0,031 (ngưỡng 0,10) và trên câu confusable là
0,125 (ngưỡng 0,20). Riêng eval-t2 có tỉ lệ confusable 0,25 (2/8 câu), nhưng ngưỡng D4 tính trên
toàn bộ bộ câu. Giữ quyết định không làm định tuyến theo tài liệu; đo lại ở mỗi phase.

### Quan sát

- **Ngưỡng từ chối không hoạt động.** Không câu no_answer nào bị từ chối, vì điểm top-1 của chúng
  nằm trong khoảng 0,48–0,84 trong khi ngưỡng là 0,35. Điểm của câu có đáp án cũng nằm trong vùng
  đó (tứ phân vị 0,74 / 0,81 / 0,85), nên một ngưỡng dense đơn thuần không tách được hai nhóm. Đây
  là lý do cần reranker và hiệu chỉnh ngưỡng ở Phase 3. Phase 1 hiệu chỉnh lại ngưỡng dense cho e5
  như một giải pháp tạm.
- Retrieval không đưa trang đúng vào top 5 ở 23/96 câu có đáp án. LLM tự trả lời "không tìm thấy"
  ở 12/96 câu, trong đó 8 câu thuộc nhóm 23 câu trượt. 15 câu trượt còn lại vẫn nhận được câu trả lời
  dù ngữ cảnh không chứa trang đáp án. Chưa kiểm tra thủ công xem đó là câu trả lời đúng từ trang
  khác hay là bịa, nên chưa thể kết luận prompt có bịa khi thiếu ngữ cảnh hay không.
- ROUGE-L thấp một phần vì gpt-oss-120b trả lời dài (trung vị 447 ký tự) so với câu mẫu ngắn.
  Chỉ dùng ROUGE-L để so sánh giữa các cấu hình.

## Cấu hình pipeline

MiniLM `paraphrase-multilingual-MiniLM-L12-v2` (384 chiều, 128 token); cửa sổ 105 từ, chồng 18 từ,
theo trang; dense top 12; ngưỡng 0,35; 5 chunk vào prompt; `max_answer_tokens` 1024; Chroma
`docite_chunks`. Cấu hình đầy đủ nằm trong `evals/reports/baseline.json`.

## Kiểm chứng

- `evals/`: `pytest tests -q` → 26 passed (sau fix pass của final review); `ruff check .` → sạch.
- `ai/`: `pytest tests/ -q` → 12 passed; `ruff check src/ tests/` → sạch.
- `apps/api` unit tests sau khi đổi model mặc định: 22 passed.
- Cả `baseline` và `baseline-retrieval` đều có cross-tenant leaks = 0. Lưu ý: hai lần chạy này có trước probe rò rỉ mới (retrieve với mọi document_id của corpus), nên con số 0 lúc đó chỉ chứng minh bộ lọc document_id; probe sẽ được đo từ lần chạy Phase 1.

## Rủi ro chưa giải quyết

- Câu hỏi do nhóm tự viết nên điểm tuyệt đối lạc quan; chỉ so sánh giữa các cấu hình mới có ý nghĩa.
- Đáp án theo trang trên cửa sổ 105 từ: Recall đo được là cận dưới cho các chunker sau (chunk dài
  hơn, nhiều trang hơn).
- `t1-d1` chứa văn bản luật hai lần. Hai bản chiếm hai vị trí trong top 5 với điểm bằng nhau; cả
  hai bản đều được tính là đáp án đúng (quyết định F).
- Model sinh câu trả lời đã đổi so với lúc lập plan. ROUGE-L giữa các lần chạy chỉ so được khi cùng model.
- Free tier Groq: 200K token/ngày cho mỗi model, mà một lần chạy có sinh câu trả lời tốn khoảng
  135K token, nên mỗi ngày chỉ chạy được một lần.

## Quyết định tiếp theo

- Phase 1 (plan đã duyệt): embedder e5-small, collection `docite_chunks_v2`, cột
  `documents.chunker_version`, script re-ingest, hiệu chỉnh lại ngưỡng dense. So sánh với
  `baseline-retrieval`.
