import { expect, test, type Page } from "@playwright/test";
import { document, documentList, invite, member, message, mockApi } from "./mock.ts";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

const SOURCE = { document_id: "doc-1", filename: "quy-che.pdf", page_number: 4, excerpt: "Phụ cấp lưu trú.", chunk_index: 0, section_path: "Điều 7" };

/** Controls under 44 px. A number in a sentence is exempt (WCAG 2.5.8), and so are links in running text. */
async function smallControls(page: Page, screen: string) {
  return page.evaluate((screen) => [...globalThis.document.querySelectorAll<HTMLElement>("button, a[href], select, input")]
    .filter((control) => control.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .filter((control) => !control.matches(".docite-citation-number, .sr-only") && getComputedStyle(control).display !== "inline")
    .filter((control) => { const box = control.getBoundingClientRect(); return Math.round(box.height) < 44 || Math.round(box.width) < 44; })
    .map((control) => { const box = control.getBoundingClientRect(); return `${screen}: ${control.ariaLabel || control.innerText || control.id || control.className} ${Math.round(box.width)}x${Math.round(box.height)}`; }), screen);
}

/** Anything that sticks out of its panel to the right. */
async function sticksOut(page: Page, screen: string) {
  return page.evaluate((screen) => [...globalThis.document.querySelectorAll<HTMLElement>(".docite-panel")].flatMap((panel) => {
    const edge = panel.getBoundingClientRect().right + 0.5;
    return [...panel.querySelectorAll<HTMLElement>("*")]
      .filter((inside) => inside.checkVisibility() && inside.getBoundingClientRect().right > edge && !inside.closest(".sr-only"))
      .map((inside) => `${screen}: ${inside.innerText || inside.className} sticks out`);
  }), screen);
}

test("touch targets are 44px and stay in their panel", async ({ page }) => {
  const small: string[] = [];
  const check = async (screen: string) => {
    // A dialog grows while it opens. Endless animations are not waited for.
    await page.evaluate(() => Promise.all(globalThis.document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Infinity).map((one) => one.finished)));
    small.push(...await smallControls(page, screen), ...await sticksOut(page, screen));
  };

  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  for (const url of ["/auth", "/auth?tab=register", "/auth?tab=invite", "/auth?recovery=1"]) {
    await page.goto(url);
    await expect(page.locator("form button[type=submit]")).toBeEnabled();
    await check(url);
  }

  await mockApi(page, {
    "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `doc-${i + 1}` }))) },
    "GET /v1/documents/:id/chunks": { json: { items: [{ chunk_index: 0, page_number: 4, section_path: "Điều 7", content: "Phụ cấp lưu trú." }] } },
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Quy trình xin nghỉ phép dài ngày của nhân viên" }] } },
    "GET /v1/chat/sessions/:id/messages": { json: { items: [message({ content: "Có phụ cấp.[[1]]", sources: [SOURCE] }), message({ id: "message-2", sources: [SOURCE] })] } },
    "GET /v1/members": { json: { items: [member(), member({ id: "user-2", email: "b@example.com", role: "member" })] } },
    "GET /v1/members/invites": { json: { items: [invite({ role: "admin" })] } },
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Có phụ cấp.")).toBeVisible();
  await page.getByRole("button", { name: "Lịch sử (1)" }).click();
  await check("chat");
  await page.getByRole("button", { name: /^Tùy chọn cho/ }).click();
  await check("chat menu");
  await page.getByRole("menuitem", { name: "Đổi tên" }).click();
  await check("rename");
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
  await check("account menu");
  await page.keyboard.press("Escape");
  await page.locator(".docite-citation-number").click();
  await expect(page.locator(".docite-reader")).toBeVisible();
  await check("reader");
  await page.goto("/app/documents");
  await expect(page.getByRole("button", { name: "Trang sau" }).locator("visible=true")).toBeVisible();
  await check("documents");
  await page.goto("/app/members");
  await expect(page.getByRole("button", { name: "Thu hồi" }).locator("visible=true")).toBeVisible();
  await check("invites");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await page.getByRole("button", { name: "Thao tác với b@example.com" }).locator("visible=true").click();
  await check("members");
  await page.goto("/app/settings");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check("settings");

  expect(small).toEqual([]);
});
