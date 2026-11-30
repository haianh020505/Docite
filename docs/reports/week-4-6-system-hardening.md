# Báo cáo Tuần 4–6: Hoàn thiện module hệ thống

Cập nhật: 2026-11-11

## Mục tiêu

- Đóng các lỗ hổng còn lại của member/invite, documents và chat trước khi chuyển sang module AI.
- Bảo đảm quota, file, chunk PostgreSQL và vector Chroma luôn nhất quán khi upload, xóa, ingestion lỗi hoặc server khởi động lại.
- Viết đủ các test bảo mật bắt buộc trong [tenancy-and-privacy.md](../tenancy-and-privacy.md).

## Quyết định của người dùng (2026-11-11)

- Invite: mã `member` dùng được nhiều lần, mã `admin` chỉ dùng được 1 lần, cả hai hết hạn sau 7 ngày.
- Ingestion lỗi: giữ dòng tài liệu ở trạng thái `failed` kèm thông báo tiếng Việt và hoàn quota ngay. Xóa tài liệu `failed` không hoàn quota lần nữa.
- Upload lại đúng nội dung của một tài liệu `failed` sẽ thay thế dòng lỗi. Trùng với tài liệu `processing`/`ready` vẫn trả 409.

Cả ba đã được ghi vào [DECISIONS.md](../DECISIONS.md).

## Implementation

### Members và phân quyền

- Hạ quyền/vô hiệu hóa admin khóa toàn bộ admin đang hoạt động theo thứ tự `id` trước khi khóa user đích. Hai admin hạ quyền nhau cùng lúc không còn làm tenant mất admin cuối cùng, cũng không deadlock.
- `get_current_user` đọc lại `role` và `is_active` từ PostgreSQL ở mỗi request. Admin bị hạ quyền mất quyền ngay; user bị vô hiệu hóa nhận 401 ngay, thay vì chờ access token 15 phút hết hạn.

### Documents và ingestion

- Upload kiểm tra chữ ký `%PDF-` ngoài đuôi `.pdf` (422 nếu sai). Nếu commit DB lỗi, file vừa ghi bị xóa để không thành file mồ côi.
- Ingestion chạy đọc PDF và embedding trong thread (`asyncio.to_thread`), nên event loop của API không bị chặn.
- Ingestion thành công lưu chunk text vào bảng `chunks`, cập nhật `page_count`, `chunk_count`, trạng thái `ready` trong một transaction.
- Ingestion lỗi hoặc PDF không có text: chuyển `failed` kèm `error_message` tiếng Việt, hoàn quota, xóa vector và file.
- Khi khởi động, các tài liệu còn `processing` (do `BackgroundTasks` mất khi restart) được chuyển `failed` và hoàn quota.
- Xóa tài liệu: trả 409 nếu đang `processing`. Nếu không, xóa dòng (chunk theo `ON DELETE CASCADE`) và commit trước, rồi mới xóa vector và file theo kiểu best effort, có log lỗi.
- Giao diện Trang Tài liệu hiển thị lý do lỗi dưới tài liệu `failed`.

### Chat

- Mỗi citation có thêm `document_id`.
- Lỗi Groq/Chroma trả 503 "Hệ thống trả lời đang bận, vui lòng thử lại sau." và ghi log, thay vì lỗi 500.

### Dọn dẹp

- Xóa các file mock/scaffold frontend không còn được import: `apps/web/src/api/` (`httpApi.ts`, `mockApi.ts`, `types.ts`, `README.md`) và `apps/web/src/lib/api.ts`.
- [api-contract.md](../api-contract.md) cập nhật các mã 401/409/422/503 mới, quy tắc invite, vòng đời tài liệu `failed` và lỗi chat.
- Sửa 2 test cũ trong `test_auth.py` bị tráo assertion cho nhau (tái sử dụng recovery proof → 400; mã mời member dùng lại → 201), thêm kiểm tra mã mời admin chỉ dùng 1 lần.

## Evidence

Chạy ngày 2026-11-11 trên database mà `DATABASE_URL` trỏ tới, đang ở migration `20261103_0008 (head)`:

- `apps/api`: `pytest tests/`: **83 passed**.
- `apps/api`: `ruff check .`: **pass**. `ruff format --check .` còn báo 2 file có sẵn từ trước, không thuộc phạm vi thay đổi (`20261102_0007_drop_otp_hash_unique_constraint.py`, `tests/unit/test_config.py`).
- `ai`: `pytest tests/`: **6 passed**; `ruff check src/`: **pass**.
- `apps/web`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build`: **pass**.

Test mới:

| File | Nội dung |
|---|---|
| `test_members_admin_race.py` | Hạ quyền/vô hiệu hóa admin đồng thời; admin cuối cùng; token cũ mất quyền ngay |
| `test_document_delete.py` | Xóa khi đang xử lý, xóa đầy đủ, lỗi vector store, tệp không phải PDF, commit upload lỗi, chat 503 |
| `test_ingestion_lifecycle.py` | Lưu chunk, lỗi/không có text hoàn quota đúng 1 lần, upload lại thay bản lỗi, khôi phục khi khởi động |
| `test_security_boundaries.py` | 401 không có JWT (11 endpoint), member bị 403 khi quản lý thành viên, cách ly tài liệu/thành viên giữa tenant, chat riêng tư kể cả với admin |
| `ai/tests/test_pipeline_nonblocking.py` | Ingestion không chặn event loop |

Test chat riêng tư đã được kiểm chứng: bỏ điều kiện `user_id` trong `chat.py` thì test báo lỗi đúng.

## Unresolved risks

- Integration test chạy trên chính database của `DATABASE_URL`. Test tự xóa tenant của mình, nhưng `test_startup_recovery_fails_interrupted_documents` gọi bước khôi phục trên mọi tenant: chạy test đúng lúc API đang xử lý tài liệu thật sẽ làm tài liệu đó thành `failed`.
- Chưa có test end-to-end với Chroma thật cho `test_cross_tenant_retrieval`; hiện chỉ có unit test chứng minh mọi truy vấn vector đều có bộ lọc `tenant_id`. Sẽ làm cùng module AI.
- Migration rollback (`upgrade head → downgrade base → upgrade head`) chưa chạy vì chưa có database test disposable riêng.
- Chưa có kiểm tra trên trình duyệt cho các luồng mới (lỗi tài liệu, upload lại, hạ quyền).

## Next decisions

- Chuyển sang module AI: BM25 trên bảng `chunks`, RRF, reranking, multi-query, benchmark.
- Tính năng xem PDF đã tải lên: chưa chốt làm.

## Cập nhật 2026-11-17: Toàn vẹn vòng đời tài liệu

Kế hoạch: [2026-11-12-document-lifecycle-integrity.md](../superpowers/plans/2026-11-12-document-lifecycle-integrity.md).

### Mục tiêu

PostgreSQL là nguồn sự thật, Chroma chỉ là chỉ mục. Xử lý 3 lỗ hổng:

1. Vector của tài liệu chưa `ready` (đang xử lý, lỗi) hoặc đã xoá vẫn có thể được tìm thấy khi hỏi đáp.
2. Xoá vector sau khi xoá tài liệu chỉ là best effort; nếu lỗi thì vector mồ côi nằm lại mãi.
3. Citation đã lưu trong lịch sử chat vẫn giữ tên tệp và trích đoạn của tài liệu đã bị xoá.

### Implementation

- `ai`: `search()` nhận thêm `document_ids` và lọc `tenant_id` AND `document_id $in`. Danh sách rỗng thì từ chối ngay, không embed và không gọi LLM. Thêm `list_document_ids(tenant_id)` / `list_document_vector_ids`.
- API chat: `list_ready_document_ids(session, tenant_id)` lấy ID tài liệu `ready` của tenant, truyền vào `answer_question`.
- API xoá tài liệu: `redact_document_citations` thay mọi citation của tài liệu đó trong mọi tin nhắn của tenant bằng `{"deleted": true}`, chạy trong cùng transaction với lệnh xoá. Nội dung câu trả lời giữ nguyên. Nếu redaction lỗi thì không xoá gì cả.
- Khởi động: `sweep_orphan_vectors()` chạy sau `recover_interrupted_documents()`. Với từng tenant, xoá vector của mọi document ID không `ready` trong PostgreSQL. Lỗi chỉ ghi log, không chặn khởi động.
- Web: ánh xạ citation từ API sang `Citation` (sửa luôn lỗi cũ: tên tệp/trang bị `undefined` vì truyền thẳng object API). Citation đã xoá hiển thị chip xám "Tài liệu đã bị xoá", không có trang hay trích đoạn.
- Tài liệu: [api-contract.md](../api-contract.md), 3 dòng mới trong [DECISIONS.md](../DECISIONS.md), [tenancy-and-privacy.md](../tenancy-and-privacy.md).

### Evidence (2026-11-17)

- `ai`: `pytest tests/`: **10 passed**; `ruff check src/ tests/`: **pass**.
- `apps/api`: `pytest tests/`: **88 passed**; `pytest tests/integration/ -m integration`: **66 passed**; `ruff check .`: **pass**. `ruff format --check .` vẫn chỉ báo 2 file có sẵn từ trước (như trên).
- `apps/web`: `npm run lint`, `npm run build`: **pass**.

Test mới:

| File | Nội dung |
|---|---|
| `ai/tests/test_vectorstore.py` | Bộ lọc `$and` tenant + document, danh sách rỗng không query, `list_document_ids` theo tenant |
| `ai/tests/test_pipeline_document_scope.py` | Không có tài liệu ready → từ chối, không embed/search; `document_ids` được truyền xuống search |
| `test_document_delete.py` | Chat chỉ tìm trong tài liệu `ready`; xoá tài liệu redact citation ở mọi session của tenant nhưng không đụng tenant khác; redaction lỗi thì giữ nguyên tài liệu |
| `test_ingestion_lifecycle.py` | Sweep xoá vector của tài liệu `failed` và ID không tồn tại, giữ tài liệu `ready`; sweep lỗi không chặn khởi động |

### Unresolved risks

- Nếu tài liệu bị xoá trong lúc một câu hỏi đang được trả lời (từ lúc query Chroma đến lúc lưu tin nhắn, gồm cả thời gian gọi Groq: khoảng 1–5 giây), câu trả lời mới vẫn có thể trích dẫn nó và được lưu chưa redact. Cách sửa: trước khi lưu tin nhắn, khoá chia sẻ (`FOR SHARE`) các tài liệu được trích và thay ID không còn `ready` bằng `{"deleted": true}`.
- Nội dung câu trả lời có thể diễn giải lại tài liệu đã xoá; chỉ trích đoạn và tên tệp bị xoá.
- Sweep đọc danh sách tenant từ PostgreSQL, nên vector của tenant không còn dòng trong DB sẽ không được dọn (hiện chưa có tính năng xoá tenant).
- `messages.sources` chưa có GIN index; xoá tài liệu sẽ chậm dần nếu tenant có rất nhiều tin nhắn.
- Chưa kiểm tra thủ công trên trình duyệt chip "Tài liệu đã bị xoá" với API thật.
