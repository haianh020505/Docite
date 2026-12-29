import { expect, test, type Page } from "@playwright/test";
import { held, mockApi } from "./mock.ts";

const SIGNED_OUT = { status: 401, json: { detail: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." } };
const ANONYMOUS = { "POST /v1/auth/refresh": SIGNED_OUT };
const UPDATED = "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.";
const OK = { json: { message: "ok" } };

const submit = (page: Page) => page.getByRole("button", { name: "Đăng nhập", exact: true });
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
  await expect(page.getByRole("textbox", { name: "Mã mời" })).toBeVisible();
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
  await expect(page.getByRole("alert")).toContainText("Máy chủ gặp lỗi. Vui lòng thử lại.");
  up = true;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Kho tài liệu" })).toBeVisible();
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

test("sign-in shows a real source", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  await expect(page.getByText("Theo Luật Doanh nghiệp 2020, tài sản góp vốn gồm những loại nào?")).toBeVisible();
  await expect(page.getByText(/^Theo Điều\s34 Luật Doanh nghiệp 2020/)).toBeVisible();
  const figure = page.getByRole("figure", { name: "luat-doanh-nghiep-2020.pdf, trang 25" });
  await expect(figure).toBeInViewport({ ratio: 1 });
  await expect.poll(() => figure.locator("img").evaluate((picture: HTMLImageElement) => picture.complete && picture.naturalWidth)).toBeGreaterThan(0);
  const frame = (await figure.locator(".docite-auth__page").boundingBox())!;
  const mark = (await figure.locator("mark").boundingBox())!;
  expect(mark.x).toBeGreaterThanOrEqual(frame.x);
  expect(mark.y).toBeGreaterThanOrEqual(frame.y);
  expect(mark.x + mark.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(mark.y + mark.height).toBeLessThanOrEqual(frame.y + frame.height);
});

test.describe("sign-in on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });

  test("phones get only the form", async ({ page }) => {
    const pictures: string[] = [];
    page.on("request", (request) => { if (request.resourceType() === "image" && request.url().includes("cited")) pictures.push(request.url()); });
    await mockApi(page, ANONYMOUS);
    await page.goto("/auth");
    await expect(submit(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#login-email")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("figure")).toBeHidden();
    await page.waitForLoadState("networkidle");
    expect(pictures).toEqual([]);
  });
});

test("the heading names the task", async ({ page }) => {
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Đăng nhập");
  await page.getByRole("tab", { name: "Tạo tổ chức" }).click();
  await expect(heading).toHaveText("Tạo tổ chức mới");
  await page.goto("/auth?recovery=1");
  await expect(heading).toHaveText("Quên mật khẩu?");
});

for (const width of [375, 1024, 1440]) {
  test(`sign-in does not move when the fonts come late, ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 823 });
    await page.addInitScript(() => {
      const moved = globalThis as unknown as { moved: number };
      moved.moved = 0;
      new PerformanceObserver((list) => { for (const entry of list.getEntries()) moved.moved += (entry as PerformanceEntry & { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
    });
    // The worst case: the accented letters are there and the plain ones still come from the fallback.
    await page.route(/latin-(?!ext)[^/]*\.woff2$/, async (route) => { await new Promise((resolve) => setTimeout(resolve, 700)); await route.continue(); });
    await mockApi(page, ANONYMOUS);
    await page.goto("/auth");
    await expect(submit(page)).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300); // a frame after the last font, and the observer's report
    expect(await page.evaluate(() => (globalThis as unknown as { moved: number }).moved)).toBeLessThanOrEqual(0.05);
  });
}

test("a long password stops before the eye", async ({ page }) => {
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  const eye = (await page.getByRole("button", { name: "Hiện mật khẩu" }).boundingBox())!;
  const field = (await password(page).boundingBox())!;
  const padding = await password(page).evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingRight));
  expect(field.x + field.width - padding).toBeLessThanOrEqual(eye.x);
});

test("the way back is whole on the smallest phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  await page.evaluate(() => document.fonts.ready);
  const link = (await page.getByRole("link", { name: "Quay lại trang chủ" }).boundingBox())!;
  expect(link.x + link.width).toBeLessThanOrEqual(304); // the page's own margin
});

test("sign-in shows the same solid focus ring as the app", async ({ page }) => {
  await mockApi(page, ANONYMOUS);
  await page.goto("/auth");
  await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
  for (const control of [page.getByRole("tab", { name: "Đăng nhập" }), page.getByRole("button", { name: "Quên mật khẩu?" })]) {
    await control.focus();
    await expect(control).toHaveCSS("outline-color", "rgb(30, 58, 138)");
  }
  await page.goto("/auth?recovery=1");
  const back = page.getByRole("button", { name: "Quay lại đăng nhập" });
  await page.keyboard.press("Tab");
  await back.focus();
  await expect(back).toHaveCSS("outline-color", "rgb(30, 58, 138)");
});

test("two tabs never refresh at the same time", async ({ context }) => {
  let running = 0;
  let most = 0;
  let calls = 0;
  const refresh = async () => {
    calls += 1;
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 300));
    running -= 1;
    return { json: { access_token: "token" } };
  };
  const tabs = [await context.newPage(), await context.newPage()];
  for (const tab of tabs) await mockApi(tab, { "POST /v1/auth/refresh": refresh });

  await Promise.all(tabs.map((tab) => tab.goto("/app/documents")));

  for (const tab of tabs) {
    await expect(tab.getByRole("heading", { level: 1, name: "Kho tài liệu" })).toBeVisible();
  }
  expect(calls).toBe(2);
  expect(most).toBe(1);
});

test("the session is restored without Web Locks", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await mockApi(page);
  await page.goto("/app/documents");
  await expect(page.getByRole("heading", { level: 1, name: "Kho tài liệu" })).toBeVisible();
});
