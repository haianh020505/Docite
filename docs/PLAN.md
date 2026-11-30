# Kế hoạch xây dựng trong 14 tuần

Kế hoạch này giả định triển khai một phiên bản làm việc từ con số 0. Các file hiện
có, giao diện mock, mã khung, dependency và thư mục tham khảo không được xem là
tính năng đã hoàn thành. Mỗi tuần nêu rõ phần cần tạo, bằng chứng cho thấy phần
đó hoạt động và sản phẩm báo cáo ngắn cần thực hiện song song với code.

Ứng dụng web sử dụng Vite + React 19 + TypeScript + Tailwind CSS 4; API sử dụng
FastAPI + PostgreSQL 16; hệ thống retrieval sử dụng FastEmbed + ChromaDB
`PersistentClient`; và hệ thống sinh câu trả lời sử dụng Groq. Ứng dụng chạy
với một tiến trình Uvicorn và FastAPI `BackgroundTasks`; Redis, Docker và task
queue riêng nằm ngoài phạm vi.

## Quy tắc chung

- Không bao giờ nhận `tenant_id` từ body, query parameter hoặc bộ chọn tenant
  do client gửi lên. Lấy tenant từ phiên đăng nhập và áp dụng tenant đó cho mọi
  thao tác với repository, file storage và vector store.
- Chat của member chỉ thuộc về chính member đó, kể cả admin cũng không được đọc.
- Giữ toàn bộ chuỗi giao diện bằng tiếng Việt và sử dụng cấu trúc Vite; không
  chuyển ứng dụng sang Next.js.
- Không import, sửa hoặc xóa `src-CustomGPT/` và `src-docite-temp/`.
- Duy trì báo cáo ngắn vào cuối mỗi tuần, gồm: mục tiêu, phần đã triển khai,
  bằng chứng, kết quả đo được, rủi ro chưa giải quyết và quyết định tiếp theo.
- Nếu dependency hoặc model không chạy được trên máy đích, phải ghi nhận kết quả
  và áp dụng quy tắc cắt phạm vi bên dưới, không tự ý thay thế kiến trúc.

## Tuần 1 — Thiết lập baseline và đo rủi ro

**Xây dựng từ con số 0**

- Tạo cấu trúc repository cho `apps/web`, `apps/api`, `ai`, `evals`, `docs` và
  `infra`.
- Khởi tạo ứng dụng web Vite + React + TypeScript cùng các Python package cho
  FastAPI, AI và evaluation với dependency có version range có thể tái lập.
- Tạo các file `.env.example` và settings loader. Khai báo placeholder cho
  `GROQ_MODEL`, `RERANKER_MODEL`, đường dẫn storage, database URL và CORS origin;
  không commit secret.
- Thiết lập lệnh format/lint/typecheck/test và các CI job.
- Chạy các smoke benchmark nhỏ, có thể tái lập, cho: độ dài embedding/tokenizer,
  đọc/ghi Chroma local, latency request Groq và ứng viên
  `jinaai/jina-reranker-v2-base-multilingual` trên CPU (khởi động lạnh, latency
  khi chạy ổn định, memory cao nhất và phân bố score).
- Xác minh tên model của reranker FastEmbed, đồng thời ghi nhận license và kích
  thước download. Chỉ xem đây là ứng viên cho đến khi benchmark được đánh giá.

**Bằng chứng**

- Một checkout sạch cài đặt thành công và toàn bộ kiểm tra package rỗng đều pass.
- Báo cáo benchmark có thông tin máy, version model, kích thước mẫu, thời gian
  chạy lạnh/ấm và cách xử lý lỗi.
- Tokenizer của embedding chứng minh budget chunk đã chọn nằm dưới giới hạn 128
  token của model.

**Báo cáo**

- Baseline kiến trúc, các rủi ro đã đo, các giá trị mặc định được chọn và quyết
  định tiếp tục hay không tiếp tục dùng reranker ứng viên.

## Tuần 2 — Database schema, migration và nền tảng giao diện

**Xây dựng từ con số 0**

- Tạo kết nối PostgreSQL, async session của SQLAlchemy 2 và môi trường Alembic.
- Tạo migration cho tenants, users, refresh tokens, invites, documents, chunks,
  chat sessions và messages.
- Đưa `users.is_active` vào migration đầu tiên. Giữ `users.email` unique trên
  toàn hệ thống, kể cả sau khi user bị vô hiệu hóa.
- Thêm ràng buộc tenant và foreign key, kiểm tra status, timestamp và các index
  cần thiết cho việc tra cứu tenant/document/user.
- Tạo app shell Vite ban đầu: routes, module chứa chuỗi tiếng Việt, layout
  responsive, design token light mode, sidebar desktop và drawer mobile.
- Thêm health endpoint và smoke test cho database migration.

**Bằng chứng**

- Một database PostgreSQL mới có thể migrate từ đầu và rollback được.
- Có test chứng minh record của hai tenant không thể bị trả về bởi repository
  không có tenant scope.
- Web app render được ở màn hình rộng 375 px và desktop mà không cần đổi
  framework.

**Báo cáo**

- Entity relationship diagram, chiến lược migration, quy tắc ranh giới tenant
  và screenshot của app shell rỗng.

## Tuần 3 — Xác thực và bảo mật session

**Xây dựng từ con số 0**

- Implement các endpoint đăng ký tenant và admin đầu tiên, đăng nhập, `me`,
  đăng xuất và refresh.
- Hash mật khẩu bằng Argon2 thông qua `pwdlib[argon2]`.
- Phát hành JWT access token ngắn hạn chứa `sub`, `tenant_id` và `role`.
- Sinh refresh token dạng opaque bằng byte ngẫu nhiên an toàn; chỉ lưu hash
  SHA-256 trong database. Implement rotation, revoke và phát hiện reuse.
- Từ chối đăng nhập và refresh đối với user có `is_active = false`.
- Gửi refresh token bằng cookie có `httpOnly`, `Secure`, `SameSite=Lax`, path
  `/v1/auth` và thời hạn đã cấu hình. Cấu hình CORS với origin cụ thể và
  `allow_credentials=True`.
- Xây dựng API client web với `credentials: "include"`, lưu access token trong
  memory và thử refresh một lần sau lỗi 401.
- Tuần tự hóa các lệnh refresh giữa các tab bằng `navigator.locks` khi trình
  duyệt hỗ trợ; có fallback an toàn cho trình duyệt không hỗ trợ Web Locks.
  Chưa thêm grace period ở server.

**Bằng chứng**

- Test bao phủ thông tin đăng nhập sai, access token hết hạn, logout, rotation,
  refresh token bị replay, user bị vô hiệu hóa, password hash và thuộc tính
  cookie.
- Request từ trình duyệt có gửi credentials và không có tenant selector do
  client cung cấp.
- Mô phỏng hai tab refresh đồng thời không gửi cùng một refresh token.

**Báo cáo**

- Sơ đồ luồng authentication, các giả định về threat model và kết quả kiểm tra
  khả năng tương thích của Web Locks và secure cookie trên trình duyệt.

## Tuần 4 — Member, invite và các bất biến về role

**Xây dựng từ con số 0**

- Implement endpoint chỉ dành cho admin để liệt kê member, đổi role, vô hiệu
  hóa member và tạo/liệt kê/thu hồi invite.
- Implement đăng ký bằng invite một lần, có thời hạn bảy ngày.
- Claim invite một cách atomic bằng `UPDATE` có điều kiện status đang active và
  chưa hết hạn, sử dụng `RETURNING`; tạo user trong cùng transaction.
- Giữ user đã bị vô hiệu hóa và email của họ. Thêm chức năng admin kích hoạt lại
  đúng user hiện tại; việc kích hoạt lại không tạo account thứ hai và không đổi
  identity email.
- Khóa các dòng active admin bằng `SELECT ... FOR UPDATE` theo thứ tự cố định
  trước khi đổi role hoặc vô hiệu hóa. Từ chối thao tác khiến tenant không còn
  active admin.
- Thêm màn hình member và invite vào web app, bao gồm trạng thái rỗng, lỗi và
  xác nhận bằng tiếng Việt.

**Bằng chứng**

- Nhiều request claim cùng một invite chỉ tạo được đúng một user.
- Các thao tác đồng thời trên admin cuối cùng không bao giờ commit tenant có
  zero active admin.
- User bị vô hiệu hóa không thể đăng nhập, refresh token bị revoke và admin có
  thể kích hoạt lại đúng record đó.
- Member nhận 403 khi gọi thao tác chỉ dành cho admin.

**Báo cáo**

- Ma trận phân quyền, sơ đồ transaction và kết quả test race condition.

## Tuần 5 — Lưu trữ tài liệu, quota và document endpoint

**Xây dựng từ con số 0**

- Implement `StorageService` với path dạng
  `UPLOAD_DIR/<tenant_id>/<document_id>.pdf`; không bao giờ dùng tên file gốc
  làm path.
- Implement upload PDF chỉ dành cho admin, list/detail theo tenant và delete.
- Atomically reserve số lượng tài liệu và dung lượng trước khi ingestion. Áp
  dụng giới hạn 20 MB mỗi file, 20 tài liệu và 200 MB mỗi tenant với response
  413.
- Validate loại file và dọn file cũng như reservation nếu lỗi xảy ra sớm.
- Thêm bảng tài liệu, upload kéo-thả, chỉ báo quota, status badge và hộp thoại
  xác nhận delete vào web app.

**Bằng chứng**

- Test bao phủ reservation thành công, ranh giới quota, upload đồng thời,
  document ID của tenant khác, upload/delete của non-admin và nỗ lực path
  traversal.
- Delete xóa database row và file, đồng thời hoàn trả reservation.

**Báo cáo**

- Bảng tính quota, threat model của storage và walkthrough màn hình tài liệu.

## Tuần 6 — Ingestion và vertical slice hoàn chỉnh đầu tiên

**Xây dựng từ con số 0**

- Trích xuất text PDF bằng PyMuPDF nhưng vẫn giữ thông tin số trang.
- Tokenize bằng tokenizer của embedding model và tạo chunk theo trang, khoảng
  100–110 token, overlap 15–20 token.
- Ghi chunk vào PostgreSQL và vector vào collection Chroma duy nhất. Mọi row và
  vector phải mang identity tenant/document tương ứng.
- Implement ingestion bằng `BackgroundTasks`, chuyển đổi status và xử lý lỗi.
- Implement một thao tác cleanup dùng chung để xóa chunk PostgreSQL và vector
  Chroma của tài liệu; dùng thao tác này cho delete, ingestion failure và startup
  recovery.
- Khi startup, chuyển các document còn `processing` thành `failed`, xóa dữ liệu
  dở dang và hoàn quota với thông báo lỗi tiếng Việt đã quy định.
- Implement dense retrieval với Chroma tenant filter bắt buộc bằng `where`.
- Hoàn thành vertical slice đầu tiên: upload PDF, chờ Ready, hỏi một câu,
  nhận câu trả lời có căn cứ cùng citation tên file/số trang và render trong
  chat UI.

**Bằng chứng**

- Một PDF mới có thể được upload, ingest, search và citation mà không dùng
  mock data.
- Startup recovery không để lại chunk/vector dở dang và khôi phục quota.
- Query của tenant A không thể trả về vector của tenant B, kể cả khi cố tình
  cung cấp document ID.

**Báo cáo**

- Demo vertical slice, sơ đồ trạng thái ingestion, citation mẫu và các giới
  hạn chất lượng đã biết của dense-only retrieval.

## Tuần 7 — Sparse retrieval, fusion và dữ liệu phát triển

**Xây dựng từ con số 0**

- Xây dựng BM25 index theo tenant trên nội dung chunk trong PostgreSQL.
- Cache index theo tenant và invalidate sau khi ingest hoặc delete.
- Giữ câu hỏi gốc trong mọi request retrieval và deduplicate kết quả fusion bằng
  `chunk_id` ổn định.
- Kết hợp ranking dense và sparse bằng Reciprocal Rank Fusion.
- Tạo dev set tổng hợp nhỏ trên ít nhất ba tenant, có source chunk kỳ vọng và
  các câu hỏi cần từ chối.
- Thêm retrieval test cho tenant rỗng, tài liệu đã xóa và exact term.

**Bằng chứng**

- Có thể so sánh dense-only và hybrid retrieval trên cùng một tập query cố định.
- Mọi lần load BM25 và mọi fused result đều có tenant scope.
- Dev set được version hóa và không chứa dữ liệu tenant thật hay secret.

**Báo cáo**

- Bảng baseline retrieval, hành vi cache BM25 và các quan sát ban đầu về
  Hit@k/Recall@k.

## Tuần 8 — Reranking, mở rộng context và guardrail từ chối

**Xây dựng từ con số 0**

- Load multilingual reranker đã được phê duyệt qua `RERANKER_MODEL`; giữ một
  fallback được ghi chép rõ hoặc cắt phạm vi nếu reranker không chạy ổn định
  trên máy đích.
- Chỉ rerank 15–20 candidate đầu của fused result và chạy cross-encoder một lần
  với câu hỏi gốc.
- Mở rộng chunk được chọn bằng chunk lân cận (`chunk_index - 1` và
  `chunk_index + 1`) nhưng chỉ trong cùng document. Deduplicate và giới hạn
  tổng token của context cuối cùng.
- Giữ citation gắn với source chunk được retrieval; chỉ dùng text lân cận làm
  context bổ sung.
- Áp dụng no-source threshold cho reranker score, sẽ calibration sau trên dev
  set. Nếu không có candidate đạt ngưỡng, từ chối mà không gọi LLM.
- Thêm timeout và fallback lỗi cho bước sinh query variant tùy chọn để câu hỏi
  gốc luôn có thể sử dụng.

**Bằng chứng**

- Test chứng minh context expansion không thể vượt sang document hoặc tenant
  khác.
- Độ dài context nằm trong giới hạn đã cấu hình.
- Câu hỏi không có source không gọi Groq; lỗi reranker được fallback an toàn.

**Báo cáo**

- Quyết định dựa trên benchmark reranker, sơ đồ lắp ráp context và ví dụ về câu
  trả lời có căn cứ so với câu trả lời bị từ chối.

## Tuần 9 — Multi-query retrieval và chat riêng tư

**Xây dựng từ con số 0**

- Sinh tối đa 3–5 query variant tiếng Việt nhưng luôn giữ câu hỏi gốc.
- Áp dụng timeout 1,5 giây cho bước sinh variant. Nếu timeout, output sai định
  dạng hoặc provider lỗi, chỉ retrieval bằng câu hỏi gốc.
- Chạy dense và BM25 cho các variant, fusion và deduplicate theo `chunk_id`,
  sau đó chỉ rerank một lần bằng câu hỏi gốc.
- Implement tạo/liệt kê session riêng tư và thao tác message có scope đồng thời
  theo `tenant_id` và `user_id`. Trả về 404 cho session của user khác, kể cả
  khi người yêu cầu là admin.
- Bổ sung các case multi-query và refusal vào mini dev set trước khi chọn
  threshold.

**Bằng chứng**

- Groq lỗi khi sinh variant không ngăn được câu trả lời từ query gốc.
- Test session giữa các user trong cùng tenant pass.
- RRF output không có `chunk_id` trùng trước khi reranking.

**Báo cáo**

- Ngân sách latency, ma trận fallback và bằng chứng test chat riêng tư.

## Tuần 10 — Hoàn thiện sản phẩm và tích hợp API thật

**Xây dựng từ con số 0**

- Thay toàn bộ mock data trong trình duyệt bằng API client thật.
- Hoàn thiện redirect authentication, trạng thái loading/error/empty, polling
  status document, điều hướng chat session, citation chip và quản lý member.
- Đảm bảo các control theo role chỉ có tác dụng hiển thị; API vẫn là nơi thực
  thi quyền hạn.
- Xác minh mọi frontend request không gửi `tenant_id` như một bộ chọn tenant.
- Thêm label có khả năng truy cập, thao tác bàn phím, kiểm tra responsive và
  hành vi drawer mobile.

**Bằng chứng**

- Browser walkthrough hoàn thành đăng ký, tham gia bằng invite, đăng nhập,
  upload, chat, xem citation, vô hiệu hóa/kích hoạt lại member và logout với
  API local thật.
- Không cần localStorage mock session hoặc sample invite path cho luồng sử
  dụng bình thường.

**Báo cáo**

- Walkthrough end-to-end sản phẩm, các vấn đề khi tích hợp API và checklist
  accessibility.

## Tuần 11 — Implement evaluation và bộ security test

**Xây dựng từ con số 0**

- Implement evaluation runner trong `evals/` cho bộ dữ liệu synthetic nhiều
  tenant.
- Báo cáo Recall@k, MRR và ROUGE-L với tokenizer phù hợp tiếng Việt, tách theo
  từng tenant và toàn bộ hệ thống.
- Đếm số chunk khác tenant trong retrieval result; giá trị bắt buộc là zero.
- Thêm API và AI CI test cho cross-tenant retrieval/document, role bị cấm,
  thiếu authentication, session riêng tư, invite race và invariant của admin.
- Không đưa LLM quality evaluation vào CI thông thường vì tốn chi phí và kết
  quả biến động; tạo command có thể tái lập và tài liệu hóa để chạy thủ công.

**Bằng chứng**

- Evaluation tạo được machine-readable result và bản tóm tắt dễ đọc từ một
  checkout sạch.
- Security test chạy trong CI mà không cần credential thật hay dữ liệu tenant
  thật.

**Báo cáo**

- Evaluation protocol, ma trận test và kết quả chất lượng/bảo mật đầu tiên.

## Tuần 12 — Calibration, hardening và bản nháp báo cáo cuối

**Xây dựng từ con số 0**

- Chạy evaluation trên một dev slice cố định và calibration refusal threshold
  bằng các câu hỏi có source và không có source.
- Đo latency ingestion, retrieval và answer ở trạng thái cold/warm, dung lượng
  Chroma, memory usage và hành vi quota.
- Chỉ sửa các lỗi đã đo được; ghi lại mọi đánh đổi về chất lượng.
- Viết bản nháp các phần cuối của báo cáo: bài toán, kiến trúc, tenancy,
  retrieval, evaluation, giới hạn và các vấn đề đạo đức/bảo mật.
- Xác nhận license model, biến môi trường, hướng dẫn cài đặt và hành vi recovery.

**Bằng chứng**

- Giá trị threshold và metric được ghi cùng version dataset và model.
- Report command có thể tái lập tạo ra cùng retrieval-side result với fixed seed.

**Báo cáo**

- Bản nháp đầu tiên hoàn chỉnh với bảng, sơ đồ và phần giới hạn của hệ thống.

## Tuần 13 — Buffer, review và cắt phạm vi

**Xây dựng từ con số 0**

- Dành tuần này cho lỗi tích hợp, sửa migration, vấn đề trình duyệt, regression
  hiệu năng và phản hồi của giảng viên/người hướng dẫn.
- Chạy lại toàn bộ security test và tenant-isolation test từ môi trường sạch.
- Thực hiện manual attack review: JWT tenant claim bị thay đổi, đoán document
  ID, session ID của user khác, replay refresh token, dùng lại invite và path
  traversal.
- Nếu thiếu thời gian, cắt theo thứ tự: query variant, tối ưu reranker, visual
  polish và pagination không thiết yếu. Tuyệt đối không cắt tenant filter,
  chat riêng tư, authentication check, citation provenance, cleanup/recovery
  hoặc security test.

**Bằng chứng**

- Release-candidate checklist hoặc hoàn toàn đạt, hoặc ghi rõ từng rủi ro được
  chấp nhận và biện pháp giảm thiểu tương ứng.
- Phạm vi cuối cùng được khóa lại.

**Báo cáo**

- Risk register, quyết định cắt phạm vi và ghi chú review của người hướng dẫn.

## Tuần 14 — Phát hành, thuyết trình và khả năng tái lập

**Xây dựng từ con số 0**

- Chạy web lint, typecheck và production build; chạy lint và test của API/AI.
- Xác nhận database setup, migration, seed/evaluation command và hướng dẫn
  khởi động local từ một checkout sạch.
- Chuẩn bị demo thuyết trình: tạo tổ chức, mời member, upload PDF, hỏi câu có
  source, hiển thị citation, minh họa refusal, cho thấy chat riêng tư của member
  và minh họa vô hiệu hóa/kích hoạt lại.
- Chụp các bảng metric cuối, screenshot và sơ đồ kiến trúc.
- Tag release candidate và lưu trữ báo cáo cuối cùng cùng danh sách giới hạn
  đã biết.

**Bằng chứng**

- Tất cả CI check bắt buộc đều pass và output thực tế được ghi lại.
- Demo có thể chạy lại mà không phụ thuộc hidden state, credential thật hoặc
  thư mục tham khảo.

**Báo cáo**

- Báo cáo cuối, kịch bản thuyết trình, checklist tái lập và ghi chú bảo trì sau
  khi kết thúc môn học.

## Định nghĩa hoàn thành

Dự án chỉ được xem là hoàn thành khi đạt các tiêu chí trong product brief:
frontend Vite thật sử dụng API thật; test tenant isolation và chat riêng tư pass
trong CI; startup recovery dọn sạch toàn bộ dữ liệu dở dang; evaluation offline
báo cáo ROUGE-L/MRR/Recall@k cho ít nhất ba tenant mô phỏng; và số chunk khác
tenant trong retrieval bằng zero. Các ngưỡng chất lượng được chọn sau baseline
đầu tiên đã đo được, không tự đặt ra khi chưa có số liệu.
