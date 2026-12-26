# Tiến độ Docite

Cập nhật: 2026-11-11

## Baseline đã chạy

| Khu vực | Trạng thái | Bằng chứng |
|---|---|---|
| API tests (unit + integration PostgreSQL) | Đạt | `apps/api`: 83 passed (2026-11-11) |
| Test bảo mật bắt buộc | Đạt một phần | `test_security_boundaries.py`; cross-tenant retrieval mới có unit test bộ lọc tenant, chưa có end-to-end với Chroma thật |
| AI tests | Đạt | `ai`: 6 passed |
| API Ruff | Đạt | `ruff check .` pass; `ruff format --check .` còn 2 file có sẵn chưa format |
| Alembic current | Đạt | `20261103_0008 (head)` |
| Frontend lint/typecheck/build | Đạt | `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build` |
| Migration rollback trên database disposable | Chưa chạy | Chưa có database test riêng |
| Composite-FK integration đầy đủ | Đạt một phần | Uploader FK có integration test; chunk/session/message FK mới có unit metadata |
| ERD | Đạt | Sơ đồ Mermaid và ghi chú isolation trong [erd.md](erd.md) |
| App shell | Đạt theo phạm vi hiện tại | Vite/React shell và responsive CSS; bỏ qua kiểm tra mobile theo quyết định người dùng |
| Tuần 1 benchmark | Đạt một phần | Chưa benchmark riêng Chroma và Groq. Embedder trong [báo cáo Phase 1](reports/phase-1-embedder.md), reranker trong [báo cáo Phase 3b](reports/phase-3b-reranker-refusal.md) |
| Tuần 3–14 | Đang triển khai | Tuần 3 đạt theo phạm vi chấp nhận; các tuần sau còn scaffold/chưa hoàn chỉnh |

## Tuần

| Tuần | Trạng thái | Ghi chú |
|---|---|---|
| 1 | Dở dang | Đã chọn embedder và reranker theo số đo; chưa benchmark riêng Chroma và Groq |
| 2 | Dở dang | Schema/model có nền tảng; thiếu rollback thật, FK integration đầy đủ, ERD và browser evidence |
| Tuần 3 | Đạt theo phạm vi chấp nhận | API auth, web auth bootstrap và backend verification đạt; chấp nhận hoãn frontend concurrency test, invite API, mock-data replacement và independent review |
| 4 | Đạt | Member/invite, chống mất admin cuối khi đồng thời, quyền đọc lại từ DB mỗi request. Xem [báo cáo tuần 4–6](reports/week-4-6-system-hardening.md) |
| 5 | Đạt | Documents: kiểm tra chữ ký PDF, ingestion không chặn event loop, lưu chunk PostgreSQL, failed/hoàn quota, khôi phục khi khởi động, dọn vector/file |
| 6 | Đạt | Chat user-private có test, citation có `document_id`, lỗi Groq/Chroma trả 503 |
| 7 | Đạt | BM25 theo tổ chức trộn với tìm theo nghĩa bằng RRF, xử lý câu hỏi gõ không dấu. Xem [báo cáo Phase 3a](reports/phase-3a-hybrid-retrieval.md) |
| 8 | Đạt, trừ đoạn lân cận | Reranker, từ chối theo điểm của reranker. Chưa thêm đoạn lân cận vào context. Xem [báo cáo Phase 3b](reports/phase-3b-reranker-refusal.md) |
| 9 | Chưa làm | Multi-query/chat privacy end-to-end chưa hoàn chỉnh |
| 10 | Chưa làm | Frontend vẫn còn localStorage mock |
| 11 | Chưa làm | Evaluation/security suite đầy đủ chưa có |
| 12 | Chưa làm | Calibration/measurements chưa có |
| 13 | Chưa làm | Chưa tới release review |
| 14 | Chưa làm | Chưa tới final release |

## Thay đổi gần nhất (2026-11-11)

- Hoàn thiện module hệ thống tuần 4–6; chi tiết trong [week-4-6-system-hardening.md](reports/week-4-6-system-hardening.md).
- Xóa mock/scaffold frontend không còn dùng (`apps/web/src/api/`, `apps/web/src/lib/api.ts`).
- 2026-12-25: sửa 22 mục trong đợt audit giao diện và thêm test trình duyệt vào CI; chi tiết trong [ui-fixes.md](reports/ui-fixes.md).

## Skills/plugins khả dụng trong phiên

Các skill đã được hệ thống cung cấp: `graphify` (knowledge graph); `ponytail:ponytail` (tối giản thay đổi); `code-review` (review diff); `security-review` (rà soát bảo mật); `ui-audit` và `ui-ux-audit` (audit UI/UX); `ui-ux-pro-max`, `ui-styling`, `frontend-design`, `design`, `design-system` (thiết kế/triển khai UI); `superpowers:brainstorming`, `superpowers:writing-plans`, `superpowers:executing-plans`, `superpowers:test-driven-development`, `superpowers:systematic-debugging`, `superpowers:verification-before-completion`, `superpowers:requesting-code-review`, `superpowers:receiving-code-review`, `superpowers:dispatching-parallel-agents`, `superpowers:subagent-driven-development`, `superpowers:using-git-worktrees`, `superpowers:finishing-a-development-branch`, `superpowers:using-superpowers` (quy trình phát triển); `claude-api` (Claude API/LLM); `workflow-authoring` (workflow); `run` (chạy ứng dụng); `init` (khởi tạo CLAUDE.md); `update-config` (cấu hình harness); `statusline-setup` (status line); `keybindings-help` (keybindings); `fewer-permission-prompts` (allowlist); `loop` (lặp); `plugin-authoring` (plugin); `banner-design`, `brand`, `slides`, `ui-ux-pro-max:banner-design`, `ui-ux-pro-max:brand`, `ui-ux-pro-max:design`, `ui-ux-pro-max:design-system`, `ui-ux-pro-max:slides`, `ui-ux-pro-max:ui-styling`, `ui-ux-pro-max:ui-ux-pro-max` (thiết kế nội dung); `dataviz` (data visualization); `ponytail:ponytail-audit`, `ponytail:ponytail-debt`, `ponytail:ponytail-gain`, `ponytail:ponytail-help`, `ponytail:ponytail-review` (audit/review tối giản).

Skills đã dùng trong phiên: `graphify` (khởi tạo xử lý yêu cầu codebase), `superpowers:brainstorming` (chốt hướng audit-first), `code-review` (review độc lập các thay đổi), `ponytail:ponytail` (giảm phạm vi và tránh viết thừa).

## Quyết định tiếp theo

1. Đoạn lân cận: gửi kèm đoạn trước và sau, vì mô hình hay lấy nhầm khoản khi một điều luật bị cắt làm nhiều đoạn.
2. Tuần 1–2 vẫn dở dang: thiếu benchmark Chroma/Groq và migration rollback trên database disposable.
3. Tính năng xem PDF đã tải lên chưa được chốt.
