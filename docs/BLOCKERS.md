# Blockers Docite

Cập nhật: 2026-11-11

## 1. PostgreSQL credentials (ĐÃ GIẢI QUYẾT MỘT PHẦN)

- **Đã giải quyết:** credential trong `apps/api/.env` hoạt động; toàn bộ integration test chạy được (83 passed ngày 2026-11-11) và database ở `20261103_0008 (head)`.
- **Còn lại:** chưa có database test disposable riêng, nên chưa chạy migration rollback `upgrade head → downgrade base → upgrade head`. Integration test hiện chạy trên chính database của `DATABASE_URL` và tự dọn tenant của mình.
- **Giới hạn an toàn:** không đọc, in hoặc ghi lại nội dung `apps/api/.env`; không chạy downgrade trên database đang dùng.
- **Cách gỡ:** tạo một database disposable (ví dụ `docite_test`), trỏ `DATABASE_URL` tạm thời vào đó khi chạy rollback.

## 2. AI test dependency (ĐÃ GIẢI QUYẾT)

- **Trạng thái:** `chromadb==1.5.9` và `docite-ai` (editable) đã cài trong `ai/.venv` và `apps/api/.venv`.
- **Bằng chứng:** `ai/tests`: 6 passed.
- **Lưu ý khi chạy:** dùng Python trong virtualenv. Nếu gặp `ModuleNotFoundError: docite_ai`, cài lại editable từ đường dẫn hiện tại: `.venv\Scripts\python.exe -m pip install --no-deps -e ../../ai` trong `apps/api`.
