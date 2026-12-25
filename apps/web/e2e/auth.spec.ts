import { expect, test, type Page } from "@playwright/test";
import { held, mockApi } from "./mock.ts";

const SIGNED_OUT = { status: 401, json: { detail: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." } };
const ANONYMOUS = { "POST /v1/auth/refresh": SIGNED_OUT };
const UPDATED = "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.";
const OK = { json: { message: "ok" } };

const submit = (page: Page) => page.getByRole("button", { name: "Đăng nhập vào không gian làm việc" });
const password = (page: Page) => page.getByLabel("Mật khẩu", { exact: true });

test("password change is confirmed", async ({ page }) => {
  await mockApi(page, {
    "POST /v1/auth/change-password": OK,
    "POST /v1/auth/change-password/verify": { json: { recovery_proof: "proof" } },
    "POST /v1/auth/change-password/complete": OK,
  });
  await page.goto("/app/settings");
  await page.getByLabel("Mật khẩu hiện tại", { exact: true }).fill("mat-khau-cu");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("mat-khau-moi");
  await page.getByLabel("Xác nhận mật khẩu mới", { exact: true }).fill("mat-khau-moi");
  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await page.getByLabel("Chữ số 1").fill("123456"); // a phone fills the whole code into the first box
  await page.getByRole("button", { name: "Xác nhận mã và đổi mật khẩu" }).click();
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText(UPDATED)).toBeVisible();
});

test("password reset is confirmed", async ({ page }) => {
  await mockApi(page, {
    ...ANONYMOUS,
    "POST /v1/auth/forgot-password": OK,
    "POST /v1/auth/forgot-password/verify": { json: { recovery_proof: "proof" } },
    "POST /v1/auth/reset-password": OK,
  });
  await page.goto("/auth");
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await page.getByLabel("Email tài khoản").fill("admin@example.com");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await expect(page.getByLabel("Chữ số 1")).toHaveAttribute("autocomplete", "one-time-code");
  await page.getByLabel("Chữ số 1").pressSequentially("123456");
  await page.getByRole("button", { name: "Xác minh mã" }).click();
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("mat-khau-moi");
  await page.getByLabel("Nhập lại mật khẩu").fill("mat-khau-moi");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(submit(page)).toBeVisible();
  await expect(page.getByText(UPDATED)).toBeVisible();
  await page.getByRole("tab", { name: /Tạo tổ chức/ }).click();
  await expect(page.getByText(UPDATED)).toHaveCount(0);
});

test("signed-in visitor skips the form", async ({ page }) => {
  await mockApi(page);
  for (const address of ["/auth", "/auth?tab=register"]) {
    await page.goto(address);
    await expect(page).toHaveURL("/app/chat");
  }
  await page.goto("/auth?tab=invite");
  await expect(page.getByLabel("Mã mời", { exact: true })).toBeVisible();
  await expect(page).toHaveURL("/auth?tab=invite");
});

test("form waits for the session check", async ({ page }) => {
  const refresh = held(SIGNED_OUT);
  await mockApi(page, { "POST /v1/auth/refresh": refresh.handler });
  await page.goto("/auth");
  await password(page).fill("mat-khau-thu");
  await expect(submit(page)).toBeDisabled();
  refresh.release();
  await expect(submit(page)).toBeEnabled();
  await expect(password(page)).toHaveValue("mat-khau-thu");
});

test("failed logout stays signed out", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/logout": "offline" });
  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
  let restored = 0;
  page.on("request", (request) => { if (request.url().endsWith("/v1/auth/refresh")) restored += 1; });
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(submit(page)).toBeEnabled();
  await expect(page).toHaveURL("/auth");
  expect(restored).toBe(0);
  await expect(page.getByText(/^Chưa đăng xuất được hoàn toàn/)).toBeVisible();
});

test("session returns once the server is back", async ({ page }) => {
  let up = false;
  await mockApi(page, { "POST /v1/auth/refresh": () => (up ? { json: { access_token: "token" } } : { status: 500, json: {} }) });
  await page.goto("/app/documents");
  await expect(page).toHaveURL("/auth");
  await expect(submit(page)).toBeEnabled();
  up = true;
  await page.reload();
  await expect(page).toHaveURL("/app/documents");
});

for (const tab of ["register", "invite"]) {
  test(`fields are described, ${tab}`, async ({ page }) => {
    await mockApi(page, ANONYMOUS);
    await page.goto(`/auth?tab=${tab}`);
    await expect(page.getByLabel(/Email/)).toHaveAttribute("autocomplete", "email");
    await expect(password(page)).toHaveAttribute("autocomplete", "new-password");
    await password(page).fill("abc");
    await expect(password(page)).toHaveAttribute("aria-invalid", "true");
    await expect(password(page)).toHaveAccessibleDescription(/Mật khẩu cần tối thiểu 8 ký tự\./);
  });
}

test("show password by keyboard", async ({ page }) => {
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  await password(page).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Hiện mật khẩu" })).toBeFocused();
});
