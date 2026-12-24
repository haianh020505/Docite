import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./mock.ts";

const STEPS = ["1. Tải tài liệu", "2. Tạo đoạn chat mới", "3. Đặt câu hỏi", "4. Trả lời & Trích dẫn"];

const demo = (page: Page) => page.locator(".docite-hero__showcase");
const step = (page: Page, name: string) => page.getByRole("group", { name: "Các bước trong quy trình Docite" }).getByRole("button", { name });

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/");
});

test("demo opens on the answer", async ({ page }) => {
  await expect(step(page, STEPS[3])).toHaveAttribute("aria-pressed", "true");
  await expect(demo(page).getByText(/thời gian thử việc tối đa là 60 ngày/)).toBeVisible();
  await expect(demo(page).getByText("Trang 12 · Điều 8.2")).toBeVisible();
});

test("each step can be selected", async ({ page }) => {
  const shown = ["Kéo thả tài liệu vào đây", "Chưa chọn phiên trò chuyện", "Thời gian thử việc tối đa là bao lâu?", "Trang 12 · Điều 8.2"];
  for (const [index, name] of STEPS.entries()) {
    await step(page, name).click();
    for (const other of STEPS) await expect(step(page, other)).toHaveAttribute("aria-pressed", String(other === name));
    await expect(demo(page).getByText(shown[index], { exact: true })).toBeVisible();
  }
});

test("demo stays still", async ({ page }) => {
  const link = page.getByRole("navigation", { name: "Điều hướng trang chủ" }).getByRole("link", { name: "Bảo mật" });
  await link.focus();
  const before = await demo(page).innerText();
  await page.clock.runFor(7000);
  await expect(link).toBeFocused();
  expect(await demo(page).innerText()).toBe(before);
});

test("links go where they say", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Điều hướng trang chủ" });
  await expect(nav.getByRole("link", { name: "Câu hỏi thường gặp" })).toHaveAttribute("href", "#faq");
  await expect(nav.getByRole("link", { name: "Tài liệu" })).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" }); // the jump itself is not under test
  await nav.getByRole("link", { name: "Giải pháp" }).click();
  await expect(page).toHaveURL("/#giai-phap");
  const heading = page.locator("#giai-phap").getByRole("heading").first();
  await expect(heading).toBeInViewport();
  const header = (await page.locator(".docite-template-header").boundingBox())!;
  await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header.height);

  await page.getByRole("link", { name: "Tham gia bằng mã mời" }).click();
  await expect(page).toHaveURL("/auth?tab=invite");
});

test("tablet menu does not overlap", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "Mở menu" }).click();
  await page.getByRole("navigation", { name: "Điều hướng mobile" }).getByRole("link", { name: "Câu hỏi thường gặp" }).click(); // fails when something covers it
  await expect(page).toHaveURL("/#faq");
});
