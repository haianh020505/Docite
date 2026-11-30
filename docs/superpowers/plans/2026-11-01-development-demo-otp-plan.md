# Development Demo OTP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép mọi tài khoản dùng OTP demo cố định `123456` khi `APP_ENV=development`, trong khi production vẫn sinh OTP ngẫu nhiên và gửi email như hiện tại.

**Architecture:** Giữ nguyên endpoint và flow reset password hiện có. Chỉ thay điểm sinh OTP trong `forgot_password`: chọn `123456` theo môi trường development, còn các môi trường khác dùng `secrets.randbelow`; không trả OTP trong response và không ghi OTP vào log.

**Tech Stack:** FastAPI, SQLAlchemy async, Pydantic Settings, pytest.

**Spec:** `docs/superpowers/specs/2026-10-31-auth-flow-design.md`

## Global Constraints

- OTP demo chỉ hoạt động khi `APP_ENV=development`.
- OTP production/non-development phải tiếp tục được sinh ngẫu nhiên.
- Không lưu plaintext OTP trong database, không trả OTP qua API response và không log OTP.
- Không thay đổi cooldown, thời hạn, số lần thử sai hoặc recovery-proof flow.
- Không thêm dependency.

## Review Focus

- `APP_ENV=development`: mọi user phải nhận cùng mã `123456`; test pin tại Task 1.
- `APP_ENV=production`: OTP không được cố định; test pin tại Task 1.
- SMTP lỗi trong development: request vẫn giữ behavior hiện tại, nhưng OTP demo vẫn được lưu để verify; test hiện có phải tiếp tục pass tại Task 2.
- OTP không xuất hiện trong response/hash plaintext: test hiện có phải tiếp tục pass tại Task 2.
- Environment value viết hoa/lowercase: dùng `settings.app_env.lower()` như convention hiện tại; test pin tại Task 1.

---

### Task 1: Pin demo OTP behavior with unit tests

**Files:**
- Modify: `apps/api/tests/unit/test_email.py` only if needed for shared test conventions.
- Test: `apps/api/tests/integration/test_auth.py` (existing forgot-password tests)

**Interfaces:**
- Consumes: `app.api.v1.auth.forgot_password`, `app.core.config.settings`, existing patched `send_password_reset_email`.
- Produces: regression coverage proving the exact OTP selection rule.

- [ ] **Step 1: Add a failing test for development OTP**

Add a test that patches `settings.app_env` to `development`, patches the email sender to capture the OTP, creates a known active user through the existing integration fixture, calls `POST /v1/auth/forgot-password`, and asserts the captured OTP is exactly `"123456"`.

- [ ] **Step 2: Add a failing test for non-development OTP**

Add a test that patches `settings.app_env` to `production`, patches `secrets.randbelow` to return a known value such as `42`, calls the endpoint, and asserts the captured OTP is the six-digit formatted value `"000042"`; this proves production does not use the fixed demo value.

- [ ] **Step 3: Run the focused tests and verify they fail**

Run from `apps/api`:

```powershell
.venv\Scripts\pytest.exe tests/integration/test_auth.py -k "development_otp or production_otp" -v
```

Expected: the development test fails because the current implementation always generates a random OTP; the production test should describe the existing behavior.

### Task 2: Implement the smallest environment-gated OTP selection

**Files:**
- Modify: `apps/api/app/api/v1/auth.py:174`
- Test: `apps/api/tests/integration/test_auth.py`

**Interfaces:**
- Consumes: `settings.app_env` and existing `secrets` import.
- Produces: same `forgot_password` endpoint contract and same hashed `PasswordResetToken` persistence.

- [ ] **Step 1: Implement the selector inline at the existing OTP generation point**

Replace the unconditional random assignment with an environment-gated expression equivalent to:

```python
otp = "123456" if settings.app_env.lower() == "development" else f"{secrets.randbelow(1_000_000):06d}"
```

Do not change email sending, database commit order, cooldown, expiry, or response text.

- [ ] **Step 2: Run focused OTP tests**

Run:

```powershell
.venv\Scripts\pytest.exe tests/integration/test_auth.py -k "forgot_password" -v
```

Expected: all matching tests pass, including cooldown, invalidation, SMTP failure hiding, OTP hashing, and the new environment-gated tests. Integration tests require the configured PostgreSQL database.

- [ ] **Step 3: Run unit email tests and lint**

Run:

```powershell
.venv\Scripts\pytest.exe tests/unit/test_email.py -v
.venv\Scripts\ruff.exe check app/api/v1/auth.py tests/integration/test_auth.py
```

Expected: all tests pass and Ruff reports no violations.

- [ ] **Step 4: Verify the final diff is minimal**

Run:

```powershell
git diff -- apps/api/app/api/v1/auth.py apps/api/tests/integration/test_auth.py
```

Confirm no `.env` values, credentials, OTP logs, response fields, or production behavior were changed.

---

## Self-Review

- Spec coverage: only the requested development demo OTP is in scope; the existing auth-flow spec requirements for hashing, expiry, attempts, and privacy remain covered by current tests and unchanged code.
- Step scan: tests are added before implementation; implementation is one localized selector; verification commands are explicit.
- Type consistency: endpoint continues to use `otp: str`, hash persistence, and existing email sender signature.
- Review focus: each listed environment/security condition is covered by new or existing tests.
- Proportion: two tasks are sufficient; no config, frontend, migration, or dependency changes are required.
