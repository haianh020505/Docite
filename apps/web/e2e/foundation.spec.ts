import { expect, test } from "@playwright/test";
import { contrast } from "./layout.ts";
import { member, message, mockApi } from "./mock.ts";

const FIELD = "rgb(18, 36, 108)";
const AQUA = "rgb(133, 206, 209)";

test("Tailwind text utilities work on buttons", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/members");
  const tab = page.getByRole("tab", { name: "Mã mời" }); // declares text-sm font-semibold
  await expect(tab).toHaveCSS("font-size", "14px");
  await expect(tab).toHaveCSS("font-weight", "600");
});

test("fonts come from the site", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).hostname));
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/auth");
  await page.evaluate(() => document.fonts.ready);
  expect([...hosts].filter((host) => /googleapis|gstatic/.test(host))).toEqual([]);
  const faces = await page.evaluate(() => [...document.fonts].map((face) => ({ family: face.family.replaceAll('"', ""), loaded: face.status === "loaded" })));
  expect([...new Set(faces.map(({ family }) => family))]).toEqual(["Be Vietnam Pro", "Be Vietnam Pro Fallback"]);
  expect(faces.some(({ loaded }) => loaded)).toBe(true);
  await expect(page.locator("body")).toHaveCSS("font-family", /^"Be Vietnam Pro"/);
});

test("focus ring shows on the dark sidebar", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/documents");
  const link = page.getByRole("link", { name: "Kho tài liệu", exact: true });
  await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
  await link.focus();
  await expect(link).toHaveCSS("outline-style", "solid");
  await expect(link).toHaveCSS("outline-color", AQUA); // 7.9:1 on the sidebar; the default cobalt has 1.4:1
});

test("the landing page, sign-in and the app share their colours", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/");
  await expect(page.locator(".lp")).toHaveCSS("background-color", FIELD);
  await expect(page.locator(".lp-hero .lp-btn--solid")).toHaveCSS("background-color", AQUA);
  await page.goto("/auth");
  await expect(page.locator(".docite-auth")).toHaveCSS("background-color", FIELD);
  await mockApi(page);
  await page.goto("/app/documents");
  await expect(page.locator(".docite-app__sidebar")).toHaveCSS("background-image", new RegExp(FIELD.replace(/[()]/g, "\\$&")));
  await expect(page.locator(".docite-app__sidebar .is-active")).toHaveCSS("color", AQUA);
});

test("text reaches 4.5:1", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
    "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
    "GET /v1/members": { json: { items: [member(), member({ id: "user-2", email: "b@example.com", display_name: "Trần B", is_active: false })] } },
  });

  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Sao chép câu trả lời" }).click();
  const found: Record<string, number> = { copied: await contrast(page.getByText("Đã chép", { exact: true })) };
  found["chat input"] = await contrast(page.locator(".docite-chat__input"), "::placeholder");
  found["history search"] = await contrast(page.getByPlaceholder("Tìm cuộc trò chuyện…"), "::placeholder");
  await page.goto("/app/documents");
  found["document search"] = await contrast(page.getByPlaceholder("Tìm kiếm theo tên tài liệu…"), "::placeholder");
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  found["member search"] = await contrast(page.getByPlaceholder("Tìm theo tên hoặc email…"), "::placeholder");
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    found[`deactivated name, ${width}px`] = await contrast(page.getByText("Trần B").locator("visible=true"));
    found[`deactivated email, ${width}px`] = await contrast(page.getByText("b@example.com").locator("visible=true"));
  }
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/auth");
  found["sign-in email"] = await contrast(page.locator("#login-email"), "::placeholder");

  expect(Object.entries(found).filter(([, ratio]) => ratio < 4.5)).toEqual([]);
});

test("title follows the page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/chat");
  await expect(page).toHaveTitle("Hỏi đáp tài liệu · Docite");
  await page.getByRole("link", { name: "Kho tài liệu", exact: true }).click();
  await expect(page).toHaveTitle("Kho tài liệu · Docite");
  await page.goBack();
  await expect(page).toHaveTitle("Hỏi đáp tài liệu · Docite");
});

for (const width of [320, 360, 375]) {
  test(`bottom menu stays on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page);
    await page.goto("/app/documents");
    const menu = page.getByRole("navigation", { name: "Điều hướng di động" });
    await expect(menu.getByRole("link")).toHaveText(["Hỏi đáp", "Tài liệu", "Thành viên"]);
    await page.evaluate(() => document.fonts.ready);
    const lines = await menu.locator("a span").evaluateAll((labels) => labels.map((label) => { const range = document.createRange(); range.selectNodeContents(label); return range.getClientRects().length; }));
    expect(lines).toEqual([1, 1, 1]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
