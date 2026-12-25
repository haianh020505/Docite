import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, document, documentList, member, message, mockApi, type Reply } from "./mock.ts";

const SIGNED_OUT = { status: 401, json: { detail: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." } };
const NO_CONNECTION = "Không thể kết nối máy chủ.";

async function logIn(page: Page) {
  await page.getByLabel("Email doanh nghiệp").fill("admin@example.com");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("mat-khau-thu");
  await page.getByRole("button", { name: "Đăng nhập vào không gian làm việc" }).click();
}

/** Opens the library, lets the access token expire, then changes the type of a document. */
async function actAfterExpiry(page: Page, refresh: Reply) {
  let expired = false;
  await mockApi(page, {
    "GET /v1/documents": { json: documentList(document()) },
    "PATCH /v1/documents/:id": SIGNED_OUT,
    "POST /v1/auth/refresh": () => (expired ? refresh : { json: { access_token: "token" } }),
    "POST /v1/auth/login": { json: { access_token: "token", ...ACCOUNT } },
  });
  await page.goto("/app/documents");
  const type = page.getByRole("combobox", { name: "Loại tài liệu của quy-che.pdf" });
  await type.waitFor();
  expired = true;
  await type.selectOption("report");
}

test("network failure is in Vietnamese", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": SIGNED_OUT, "POST /v1/auth/login": "offline" });
  await page.goto("/auth");
  await logIn(page);
  await expect(page.getByRole("alert")).toContainText(NO_CONNECTION);
});

test("error without text is not shown raw", async ({ page }) => {
  await mockApi(page, {
    "POST /v1/auth/refresh": SIGNED_OUT,
    "POST /v1/auth/login": { status: 422, json: { detail: [{ msg: "x" }] } },
  });
  await page.goto("/auth");
  await logIn(page);
  await expect(page.getByRole("alert")).toContainText("Máy chủ gặp lỗi. Vui lòng thử lại.");
});

test("expired session returns to the same page", async ({ page }) => {
  await actAfterExpiry(page, SIGNED_OUT);
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.")).toBeVisible();
  await logIn(page);
  await expect(page).toHaveURL("/app/documents");
});

test("offline refresh does not sign out", async ({ page }) => {
  await actAfterExpiry(page, "offline");
  await expect(page.getByRole("alert")).toContainText(NO_CONNECTION);
  await expect(page).toHaveURL("/app/documents");
});

test("dialog shows its own error", async ({ page }) => {
  const error = "Tổ chức phải còn ít nhất một quản trị viên đang hoạt động.";
  await mockApi(page, {
    "GET /v1/members": { json: { items: [member()] } },
    "DELETE /v1/members/:id": { status: 409, json: { detail: error } },
  });
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  const dialog = page.getByRole("dialog");
  async function openDialog() {
    await page.getByRole("button", { name: "Thao tác với admin@example.com" }).click();
    await page.getByRole("menuitem", { name: "Vô hiệu hóa" }).click();
    await expect(dialog).toBeVisible();
  }

  await openDialog();
  await dialog.getByRole("button", { name: "Vô hiệu hóa" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(error);

  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();
  await openDialog();
  await expect(dialog.getByRole("alert")).toBeHidden();
});

test("rename dialog shows its own error", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "chat-1", title: "Nghỉ phép" }] } },
    "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
    "PATCH /v1/chat/sessions/:id": "offline",
  });
  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Tùy chọn cho Nghỉ phép" }).click();
  await page.getByRole("menuitem", { name: "Đổi tên" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Lưu tên" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(NO_CONNECTION);
});
