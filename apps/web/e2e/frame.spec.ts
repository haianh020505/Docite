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

test("the menu of the last visible conversation is on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await mockApi(page, { "GET /v1/chat/sessions": { json: { items: Array.from({ length: 15 }, (_, i) => ({ id: `s${i}`, title: `Cuộc ${i}` })) } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } } });
  await page.goto("/app/chat");
  const triggers = page.getByRole("button", { name: /^Tùy chọn cho Cuộc/ });
  await expect(triggers).toHaveCount(15);
  const list = (await page.locator(".docite-chat__sessions").boundingBox())!;
  const boxes = await triggers.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().bottom));
  const last = boxes.findLastIndex((bottom) => bottom <= list.y + list.height);
  await triggers.nth(last).click();
  for (const name of ["Đổi tên", "Xóa"]) {
    const item = (await page.getByRole("menuitem", { name }).boundingBox())!;
    expect(item.y + item.height).toBeLessThanOrEqual(list.y + list.height + 0.5);
  }
});

for (const [width, height] of [[1440, 900], [375, 812]]) {
  test(`the account menu says which account it is at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, { "GET /v1/auth/me": { json: LONG } }); // no display name, as after signing up
    await page.goto("/app/chat");
    await account(page).click();
    await expect(page.getByRole("menu").getByText(LONG.user.email)).toBeInViewport({ ratio: 1 });
  });
}

test("the top bar of a phone fits a long organization name", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockApi(page, { "GET /v1/auth/me": { json: LONG } });
  await page.goto("/app/chat");
  const name = (await page.getByRole("banner").getByText(LONG.tenant.name).boundingBox())!;
  const button = (await account(page).boundingBox())!;
  expect(name.x + name.width).toBeLessThanOrEqual(button.x);
  expect(button.x + button.width).toBeLessThanOrEqual(375);
});

test("the bottom menu leaves the end of the page free at 640 to 767px", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `doc-${i}` }))) } });
  await page.goto("/app/documents");
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeVisible();
  await page.evaluate(() => scrollTo({ top: globalThis.document.body.scrollHeight, behavior: "instant" }));
  const pager = (await page.getByRole("button", { name: "Trang sau" }).boundingBox())!;
  const menu = (await page.getByRole("navigation", { name: "Điều hướng di động" }).boundingBox())!;
  expect(pager.y + pager.height).toBeLessThanOrEqual(menu.y);
});

for (const [width, height] of [[1024, 600], [1440, 900]]) {
  test(`chat and reader fit the window at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const source = { document_id: "doc-1", filename: "quy-che.pdf", page_number: 4, excerpt: "Phụ cấp.", chunk_index: 0, section_path: "Điều 7" };
    const items = [...Array.from({ length: 20 }, (_, i) => message({ id: `m${i}`, content: `Câu ${i}` })), message({ id: "last", content: "Có.[[1]]", sources: [source] })];
    await mockApi(page, {
      "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items } },
      "GET /v1/documents/:id/chunks": { json: { items: Array.from({ length: 40 }, (_, i) => ({ chunk_index: i, page_number: 4, section_path: "Điều 7", content: `Đoạn ${i}. Phụ cấp.` })) } },
    });
    await page.goto("/app/chat");
    await page.locator(".docite-citation-number").click();
    const [chat, reader] = [(await page.locator(".docite-chat__window").boundingBox())!, (await page.locator(".docite-reader").boundingBox())!];
    expect(Math.round(reader.height)).toBe(Math.round(chat.height));
    expect(Math.round(reader.y)).toBe(Math.round(chat.y));
    await expect(page.getByRole("textbox", { name: /^Đặt câu hỏi/ })).toBeInViewport({ ratio: 1 });
  });
}
