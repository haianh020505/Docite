import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, member, message, mockApi } from "./mock.ts";

const MEMBERS = { "GET /v1/members": { json: { items: [member({ role: "admin" }), member({ id: "user-2", email: "b@example.com", role: "member" })] } } };
const CHATS = {
  "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
  "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
};

const MENUS = [
  { name: "account", open: "/app/settings", trigger: "Mở menu tài khoản", items: ["Cài đặt tài khoản", "Đăng xuất"] },
  // The first item is disabled: this member is already an admin.
  { name: "member", open: "/app/members", trigger: `Thao tác với ${ACCOUNT.user.email}`, items: ["Đặt thành Member", "Vô hiệu hóa"] },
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
  await page.getByRole("menuitem", { name: "Đặt thành Admin" }).press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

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
