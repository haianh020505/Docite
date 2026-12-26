import { expect, test } from "@playwright/test";
import { document, documentList, member, message, mockApi } from "./mock.ts";

const EMAIL = "nguyen_thi_minh_khai_phong_ke_hoach@congtykiemthuphanmem.example.com";
const FILE = "Bao_cao_tai_chinh_hop_nhat_quy_3_nam_2026_ban_da_kiem_toan.pdf";
const CHAT = { "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } } };

for (const width of [320, 375]) {
  test(`long names do not widen the page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page, { "GET /v1/members": { json: { items: [member({ email: EMAIL })] } }, "GET /v1/documents": { json: documentList(document({ filename: FILE })) } });
    await page.goto("/app/members");
    await page.getByRole("tab", { name: "Thành viên" }).click();
    await expect(page.getByText(EMAIL).locator("visible=true")).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.goto("/app/documents");
    await page.getByRole("button", { name: `Xóa tài liệu ${FILE}` }).locator("visible=true").click();
    const dialog = page.getByRole("dialog");
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("a failed document action is seen on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 5 }, (_, i) => document({ id: `d${i}`, filename: `t${i}.pdf` }))) }, "DELETE /v1/documents/:id": { status: 500, json: {} } });
  await page.goto("/app/documents");
  await page.getByRole("button", { name: "Xóa tài liệu t4.pdf" }).locator("visible=true").click();
  await page.getByRole("dialog").getByRole("button", { name: /^Xóa/ }).click();
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
});

for (const [width, height] of [[375, 812], [1440, 900]]) {
  test(`a long answer opens at its first line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const long = "Mức phụ cấp được tính theo từng vùng và từng cấp bậc. ".repeat(70);
    await mockApi(page, { ...CHAT, "GET /v1/chat/sessions/:id/messages": { json: { items: [message({ id: "q", role: "user", content: "Cũ" }), message({ id: "a", content: `Dòng đầu. ${long}` })] } } });
    await page.goto("/app/chat");
    const answer = page.locator(".docite-chat__bubble").last();
    await expect(answer).toBeVisible();
    await page.waitForTimeout(900); // the page glides
    const top = (await answer.boundingBox())!.y;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(height / 2);
  });
}

test("enlarged text is whole at sign-in", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/auth");
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const link = (await page.getByRole("link", { name: "Quay lại trang chủ" }).boundingBox())!;
  expect(link.x + link.width).toBeLessThanOrEqual(375);
});

test("a copy that fails says so", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }));
  await mockApi(page, { ...CHAT, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } } });
  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Sao chép câu trả lời" }).click();
  await expect(page.getByText("Không sao chép được")).toBeVisible();
});

test("a field left empty is marked for screen readers", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/auth");
  await page.locator("#login-email").fill("a@congty.vn");
  await page.locator("#login-password").fill("   ");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator("#login-password")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#login-email")).not.toHaveAttribute("aria-invalid", "true");
});

test("the empty chat is in the middle", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, { "GET /v1/documents": { json: documentList(document()) } });
  await page.goto("/app/chat");
  const words = (await page.getByText("Bắt đầu cuộc trò chuyện mới").boundingBox())!;
  const room = (await page.locator(".docite-chat__messages").boundingBox())!;
  expect(Math.abs(words.y + words.height / 2 - (room.y + room.height / 2))).toBeLessThan(40);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test("fields are 16px, or iPhones zoom in", async ({ page }) => {
    const small: string[] = [];
    const read = async (screen: string) => { small.push(...await page.locator("input:not([type=file]), textarea, select").locator("visible=true").evaluateAll((all, screen) => all.filter((one) => Number.parseFloat(getComputedStyle(one).fontSize) < 16).map((one) => `${screen}: ${one.ariaLabel || one.id || one.className}`), screen)); };
    await mockApi(page, { ...CHAT, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } }, "GET /v1/documents": { json: documentList(document()) }, "GET /v1/members": { json: { items: [member()] } } });
    for (const path of ["chat", "documents", "members", "settings"]) { await page.goto(`/app/${path}`); await page.waitForLoadState("networkidle"); if (path === "chat") await page.getByRole("button", { name: /^Lịch sử/ }).click(); await read(path); }
    await page.goto("/app/members");
    await page.getByRole("tab", { name: "Thành viên" }).click();
    await read("member list");
    await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
    await page.goto("/auth");
    await read("sign-in");
    expect(small).toEqual([]);
  });
});
