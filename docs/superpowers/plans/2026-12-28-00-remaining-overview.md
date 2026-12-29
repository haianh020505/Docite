# Phần còn lại của Docite: mục lục các plan

Cập nhật: 2026-12-28. Mỗi plan là một việc, một nhánh, một PR. File này giữ thứ tự, các quyết định đã chốt và phần dùng chung; chi tiết nằm trong từng plan.

## Các plan

| # | Plan | Loại | Cần xong trước | Lượt gọi Groq |
|---|---|---|---|---|
| 1 | [Test giới hạn upload](2026-12-28-01-upload-limits-tests.md) | test | | 0 |
| 2 | [Test tên tệp độc hại](2026-12-28-02-upload-filename-tests.md) | test | | 0 |
| 3 | [Test hai tab làm mới phiên](2026-12-28-03-two-tabs-refresh-test.md) | test | | 0 |
| 4 | [Rollback migration trong CI](2026-12-28-04-migration-rollback.md) | CI | | 0 |
| 5 | [Test của `evals/` trong CI](2026-12-28-05-evals-in-ci.md) | CI | | 0 |
| 6 | [Benchmark Chroma](2026-12-28-06-chroma-benchmark.md) | đo, bỏ được | | 0 |
| 7 | [Benchmark Groq](2026-12-28-07-groq-benchmark.md) | đo, bỏ được | | 20 |
| 8 | [ROUGE-L đủ 6 tổ chức](2026-12-28-08-rouge-six-tenants.md) | đo | | 48 |
| 9 | [Đoạn lân cận](2026-12-28-09-neighbour-passages.md) | tính năng | 8 | 72 |
| 10 | [Đi hết luồng với API thật](2026-12-28-10-real-api-walkthrough.md) | nghiệm thu | 9 | 5 |
| 11 | [Tự tấn công thử](2026-12-28-11-attack-review.md) | nghiệm thu | 2, 17 | 0 |
| 12 | [Cài từ bản clone sạch](2026-12-28-12-clean-install.md) | nghiệm thu | 18 | 1 |
| 13 | [Cập nhật tài liệu cũ](2026-12-28-13-refresh-docs.md) | tài liệu | 1–5, 9, 10 | 0 |
| 14 | [Kịch bản demo](2026-12-28-14-demo-script.md) | tài liệu | 8, 10 | 6 |
| 15 | Báo cáo cuối | **hoãn** | nhận xét của thầy | |
| 16 | [Rủi ro và phát hành](2026-12-28-16-release.md) | phát hành | tất cả, trừ 15 | 1 |
| 17 | [Từ chối tệp quá lớn trước khi đọc](2026-12-28-17-oversized-upload.md) | sửa lỗi | 1 | 0 |
| 18 | [Chặn khóa mẫu khi chạy production](2026-12-28-18-secret-guard.md) | sửa lỗi | | 0 |

Thứ tự đề xuất: 18, 1, 17, 2, 3, 4, 5, 8, 9, 6, 7, 10, 11, 12, 13, 14, 16.

Plan 4 và 5 cùng sửa `ci.yml` ở hai chỗ khác nhau. Plan 12 và 18 cùng sửa `README.md`. Ngoài các cặp đó, 1 với 17 và 8 với 9, không có hai plan nào sửa cùng một file code.

## Trạng thái

Ngày 2026-12-28 đã làm xong bảy plan, **đã merge vào `main`** ngày 2026-12-29 (`03feaf8`). CI trên `main` xanh: 140 test API, 212 test AI, 195 test trình duyệt, 68 test `evals/`.

| Plan | Nhánh | Commit | PR |
|---|---|---|---|
| 18 | `fix/secret-guard` | `60b5a3d` | [#19](https://github.com/haianh020505/Docite/pull/19) |
| 1 | `test/upload-limits` | `c3877c6` | [#20](https://github.com/haianh020505/Docite/pull/20) |
| 17 | `fix/oversized-upload` (cắt từ nhánh của plan 1, merge sau nó) | `8910952` | [#21](https://github.com/haianh020505/Docite/pull/21) |
| 2 | `test/upload-filenames` | `87622e0` | [#22](https://github.com/haianh020505/Docite/pull/22) |
| 3 | `test/two-tabs-refresh` | `2c63c54` | [#23](https://github.com/haianh020505/Docite/pull/23) |
| 4 | `ci/migration-rollback` | `abfef0e` | [#24](https://github.com/haianh020505/Docite/pull/24) |
| 5 | `ci/evals-tests` | `d5326b9` | [#25](https://github.com/haianh020505/Docite/pull/25) |

Plan 8 xong ngày 2026-12-29 đã merge ([#26](https://github.com/haianh020505/Docite/pull/26)): ROUGE-L trung bình 0,464 trên 72 câu, đọc tay thấy 5 câu sai và 1 câu không tìm thấy. Plan 9 so với các báo cáo `phase3-answers-t1`, `answers-t2` đến `answers-t5`, `phase3-answers-t6`.

Plan 9: code và test xong trên nhánh `feat/neighbour-passages`, chưa push; đã đo `t1` đến `t4`; còn `t5`, `t6` (24 lượt Groq) và so sánh mù.

Plan 6 xong ngày 2026-12-29 đã merge ([#27](https://github.com/haianh020505/Docite/pull/27)).

## Đã chốt ngày 2026-12-28

- Mốc xong: 31/01/2027. Thiếu thời gian thì bỏ plan 6 và 7 trước.
- Bỏ multi-query (tuần 9). Recall@5 đã là 0,980, và mỗi biến thể tốn một lượt gọi Groq.
- Đoạn lân cận: cho 2 đoạn đầu, cùng mục. Chỉ merge khi hơn ít nhất 3 câu trên 72, ROUGE-L không giảm quá 0,02, không thêm câu báo nhầm là không tìm thấy.
- Plan kiểm tra tìm ra lỗi thì dừng, báo chủ dự án, rồi viết plan sửa riêng. Plan 17 và 18 ra đời như vậy.
- Báo cáo cuối: chưa viết, chờ nhận xét của thầy. Khi viết: tiếng Việt, file Word.
- Demo: chạy trên laptop, có video dự phòng, không deploy trong đợt này. Chưa biết thời lượng.
- Phát hành: `v1.0.0-rc.1` rồi `v1.0.0`. Mỗi lần đẩy tag đều hỏi.

## Ràng buộc chung

- Nhánh cắt từ `origin/main`. Commit ở máy; push, PR và merge chờ chủ dự án.
- Không in nội dung `.env`. Không `git add -A`. Không đụng `src-CustomGPT/`, `src-docite-temp/` và các file đang chờ commit.
- Không thêm dependency. Không Docker, không thêm tiến trình API.
- Lệnh Python chạy bằng `.venv` của gói tương ứng; test của `evals/` dùng `.venv` của `ai/`.
- Tài khoản Groq được 100 lượt và 200.000 token trong 24 giờ (Groq báo ngày 2026-12-29). Một câu trả lời tốn khoảng 2.000 token. Plan 7, 8 và 9 chạy ba ngày khác nhau.
- Patch trong `docs/superpowers/specs/2026-12-28-remaining-prototypes/` đã chạy thử trên `main` ở `e38c622`. Áp bằng `git apply` từ thư mục gốc của repo. Nếu không áp được vì `main` đã đổi, làm tay theo patch.

## Database tạm

Không cần mật khẩu và không đụng tới PostgreSQL đang dùng. Chạy trong cùng một cửa sổ PowerShell với các lệnh test. Đã thử ngày 2026-12-28.

```powershell
$pg = "D:\Apps\PostgreSQL\16\bin"; $data = "$env:TEMP\docite-pg"
& "$pg\initdb.exe" -D $data -U docite -A trust -E UTF8 --no-locale
Start-Process "$pg\pg_ctl.exe" -ArgumentList "-D `"$data`" -o `"-p 55432 -c listen_addresses=127.0.0.1`" -l `"$data.log`" -w start" -NoNewWindow
& "$pg\createdb.exe" -h 127.0.0.1 -p 55432 -U docite docite_test
$env:DATABASE_URL = "postgresql+asyncpg://docite@127.0.0.1:55432/docite_test"
$env:INVITE_ENCRYPTION_KEY = python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
python -m alembic upgrade head
```

Trước mọi lệnh `alembic downgrade`, kiểm tra `$env:DATABASE_URL` có `:55432/`. Xong thì dọn:

```powershell
& "$pg\pg_ctl.exe" -D $data -w stop -m fast; Remove-Item -Recurse -Force $data; Remove-Item -Force "$data.log"
```
