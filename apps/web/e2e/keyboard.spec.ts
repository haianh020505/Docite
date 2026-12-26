import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, document, documentList, held, member, message, mockApi } from "./mock.ts";

const MEMBERS = { "GET /v1/members": { json: { items: [member({ role: "admin" }), member({ id: "user-2", email: "b@example.com", role: "member" })] } } };
const CHATS = {
  "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
  "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
};

const MENUS = [
  { name: "account", open: "/app/settings", trigger: "Mở menu tài khoản", items: ["Cài đặt tài khoản", "Đăng xuất"] },
  // The first item is disabled: this member is already an admin.
  { name: "member", open: "/app/members", trigger: `Thao tác với ${ACCOUNT.user.email}`, items: ["Cho làm thành viên", "Vô hiệu hóa"] },
  { name: "conversation", open: "/app/chat", trigger: "Tùy chọn cho Chat A", items: ["Đổi tên", "Xóa"] },
];

async function openPage(page: Page, url: string) {
  await mockApi(page, { ...MEMBERS, ...CHATS });
  await page.goto(url);
  if (url === "/app/members") await page.getByRole("tab", { name: "Thành viên" }).click();
}

for (const { name, open, trigger: label, items } of MENUS) {
  test(`menus work by keyboard, ${name}`, async ({ page }) => {
    await openPage(page, open);
    const trigger = page.getByRole("button", { name: label });
    const item = (text: string) => page.getByRole("menuitem", { name: text });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(item(items[0])).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item(items[1])).toBeFocused();
    await page.keyboard.press("ArrowDown"); // wraps
    await expect(item(items[0])).toBeFocused();
    await page.keyboard.press("ArrowUp"); // wraps
    await expect(item(items[1])).toBeFocused();
    await page.keyboard.press("Home");
    await expect(item(items[0])).toBeFocused();
    await page.keyboard.press("End");
    await expect(item(items[1])).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(item(items[0])).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(trigger).not.toBeFocused(); // Tab went on from the trigger
  });
}

test("focus returns after a dialog", async ({ page }) => {
  await openPage(page, "/app/members");
  const trigger = page.getByRole("button", { name: "Thao tác với b@example.com" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Cho làm quản trị viên" }).press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("focus returns after renaming a chat", async ({ page }) => {
  await openPage(page, "/app/chat");
  const trigger = page.getByRole("button", { name: "Tùy chọn cho Chat A" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Đổi tên" }).press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("focus returns after reading a document", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/documents": { json: documentList(document()) },
    "GET /v1/documents/:id/chunks": { json: { items: [{ chunk_index: 0, page_number: 1, section_path: null, content: "Nội dung" }] } },
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/documents");
  const name = page.getByRole("button", { name: "quy-che.pdf", exact: true });
  await name.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".docite-reader")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".docite-reader")).toHaveCount(0);
  await expect(name).toBeFocused();
});

for (const action of ["Đổi tên", "Xóa"]) {
  test(`Escape during a request does not lose the dialog, ${action}`, async ({ page }) => {
    const reply = held({ status: 500, json: {} });
    await mockApi(page, { ...CHATS, "PATCH /v1/chat/sessions/:id": reply.handler, "DELETE /v1/chat/sessions/:id": reply.handler });
    await page.goto("/app/chat");
    await page.getByRole("button", { name: "Tùy chọn cho Chat A" }).click();
    await page.getByRole("menuitem", { name: action }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^(Lưu tên|Xóa cuộc trò chuyện)$/ }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape"); // Chrome lets a page refuse only the first
    reply.release();
    await expect(dialog.getByRole("alert")).toBeVisible();
  });
}

test("upload shows focus", async ({ page }) => {
  await openPage(page, "/app/documents");
  const input = page.locator("input[type=file]");
  await input.waitFor({ state: "attached" });
  for (let i = 0; i < 20 && !(await input.evaluate((el) => el === globalThis.document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  await expect(page.locator(".docite-upload")).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".docite-upload")).toHaveCSS("outline-width", "2px");
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } });

  test("copy is visible on touch", async ({ page }) => {
    await openPage(page, "/app/chat");
    const opacity = await page.getByRole("button", { name: "Sao chép câu trả lời" }).evaluate((el) => {
      let total = 1;
      for (let node: Element | null = el; node; node = node.parentElement) total *= Number(getComputedStyle(node).opacity);
      return total;
    });
    expect(opacity).toBe(1);
  });
});

for (const width of [375, 768]) {
  test(`Tab stays in the reader that covers the page, ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, { "GET /v1/documents": { json: documentList(document()) }, "GET /v1/documents/:id/chunks": { json: { items: [{ chunk_index: 0, page_number: 1, section_path: null, content: "Nội dung." }] } } });
    await page.goto("/app/documents");
    const name = page.getByRole("button", { name: "quy-che.pdf", exact: true }).locator("visible=true");
    await name.focus();
    await page.keyboard.press("Enter");
    const reader = page.locator(".docite-reader");
    await expect(reader).toBeFocused();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => { const at = globalThis.document.activeElement!; return at === globalThis.document.body || at.closest(".docite-reader") !== null; })).toBe(true);
    }
    // Grown to a column beside the list, the page is usable again.
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => page.locator("[inert]").count()).toBe(0);
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.locator("[inert]").count()).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Đóng tài liệu" }).click();
    await expect(name).toBeFocused();
    expect(await page.locator("[inert]").count()).toBe(0);
  });
}

for (const [name, path, first, second, last] of [["sign-in", "/auth", "Đăng nhập", "Tạo tổ chức", "Mã mời"], ["members", "/app/members", "Mã mời", "Thành viên", "Thành viên"]]) {
  test(`tabs work with the arrows, ${name}`, async ({ page }) => {
    await mockApi(page, name === "sign-in" ? { "POST /v1/auth/refresh": { status: 401, json: {} } } : MEMBERS);
    await page.goto(path);
    const tab = (text: string) => page.getByRole("tab", { name: text });
    await tab(first).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(second)).toBeFocused();
    await expect(tab(second)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: second })).toBeVisible();
    await page.keyboard.press("Home");
    await expect(tab(first)).toBeFocused();
    await page.keyboard.press("ArrowLeft"); // wraps
    await expect(tab(last)).toBeFocused();
    await expect(page.locator("[role=tab][tabindex='0']")).toHaveCount(1); // one stop for the whole row
  });
}
