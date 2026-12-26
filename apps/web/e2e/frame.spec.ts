import { expect, test, type Page } from "@playwright/test";
import { expectOnScreen } from "./layout.ts";
import { ACCOUNT, MEMBER, document, documentList, message, mockApi } from "./mock.ts";

const LONG = {
  user: { ...ACCOUNT.user, email: "nguyen.thi.minh.khai.phong-ke-hoach@congtykiemthuphanmem.example.com" },
  tenant: { id: "tenant-1", name: "Tổng công ty Cổ phần Kiểm thử Phần mềm Việt Nam" },
};
const account = (page: Page) => page.getByRole("button", { name: "Mở menu tài khoản" });

/** How many visible elements hold exactly this text themselves. */
const shown = (page: Page, text: string) => page.getByText(text, { exact: true }).locator("visible=true").count();

test("the frame says each thing once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await page.goto("/app/chat");
  await expect(account(page)).toBeVisible();
  expect(await shown(page, ACCOUNT.tenant.name)).toBe(1);
  expect(await shown(page, ACCOUNT.user.email)).toBe(1);
  expect(await shown(page, "Quản trị viên")).toBe(1);
  expect(await shown(page, "Workspace")).toBe(0);
});

for (const [width, height] of [[1440, 900], [1280, 600], [768, 1024], [375, 812]]) {
  test(`account menu stays on screen at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page);
    await page.goto("/app/documents");
    await account(page).click();
    await expect(page.getByRole("menuitem", { name: "Cài đặt tài khoản" })).toBeInViewport({ ratio: 1 });
    await expectOnScreen(page, page.getByRole("menuitem", { name: "Đăng xuất" }));
    await page.mouse.click(width - 5, height / 2); // outside
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
}

test("long names stay in the sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, { "GET /v1/auth/me": { json: LONG } });
  await page.goto("/app/chat");
  await expect(account(page)).toBeVisible();
  const wide = await page.locator(".docite-app__sidebar").evaluate((sidebar) => {
    const edge = sidebar.getBoundingClientRect().right;
    return [...sidebar.querySelectorAll("*")].filter((el) => el.getBoundingClientRect().right > edge).map((el) => el.className);
  });
  expect(wide).toEqual([]);
  const email = page.getByText(LONG.user.email).locator("visible=true");
  await expect(email).toHaveCSS("text-overflow", "ellipsis");
  expect(await email.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("account button stays in view on a long page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `doc-${i}` }))) } });
  await page.goto("/app/documents");
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeAttached();
  await page.evaluate(() => scrollTo({ top: globalThis.document.body.scrollHeight, behavior: "instant" }));
  await expect(account(page)).toBeInViewport({ ratio: 1 });
});

test("a member sees no member page in the menu", async ({ page }) => {
  await mockApi(page, { "GET /v1/auth/me": { json: MEMBER } });
  await page.goto("/app/chat");
  await expect(page.getByRole("navigation").locator("visible=true").getByRole("link")).toHaveCount(2);
  expect(await shown(page, "Thành viên")).toBe(1); // the role, in the account button
});

test("the chat input is in view without scrolling the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const items = Array.from({ length: 30 }, (_, i) => message({ id: `m${i}`, role: i % 2 ? "assistant" : "user", content: `Câu ${i}` }));
  await mockApi(page, { "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items } } });
  await page.goto("/app/chat");
  await expect(page.getByText("Câu 29")).toBeInViewport(); // the last message, scrolled to inside the chat
  await expect(page.getByRole("textbox", { name: /^Đặt câu hỏi/ })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
});
