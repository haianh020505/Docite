import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./mock.ts";

const LAW = "luat-doanh-nghiep-2020.pdf, trang 25";
const BEDS = "chi-tieu-kinh-te-xa-hoi-2025.pdf, trang 15";
const REFUSAL = "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.";

const hero = (page: Page) => page.locator(".lp-hero");
const question = (page: Page, index: number) => hero(page).locator("button[aria-expanded]").nth(index);
const openQuestions = (page: Page) => hero(page).locator('button[aria-expanded="true"]');
const sourceNumber = (page: Page) => hero(page).locator(".lp-answer:not([inert])").getByRole("button", { name: /^Nguồn 1/ });

function sidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test.beforeEach(async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/");
});

test("sample question opens its page", async ({ page }) => {
  await expect(page.getByRole("article", { name: LAW })).toContainText("Điều 34. Tài sản góp vốn");
  await question(page, 1).click();
  await expect(page.getByRole("article", { name: BEDS })).toContainText("6.650");
  await expect(openQuestions(page)).toHaveText("Năm 2025 toàn tỉnh có bao nhiêu giường bệnh?");
});

test("not found shows no page", async ({ page }) => {
  await question(page, 2).click();
  await expect(hero(page).getByText(REFUSAL)).toBeVisible();
  await expect(hero(page).getByRole("article")).toHaveCount(0);
});

test("the last question wins", async ({ page }) => {
  await question(page, 1).click();
  await question(page, 2).click();
  await question(page, 0).click();
  await expect(hero(page).getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article", { name: LAW })).toBeVisible();
  await expect(openQuestions(page)).toHaveCount(1);
  await expect(question(page, 0)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => hero(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0); // no flight is left over
});

test("closed answers take no focus", async ({ page }) => {
  await question(page, 1).click();
  const numbers = hero(page).locator("button[aria-label^='Nguồn 1']");
  await expect(numbers).toHaveCount(2);
  const takesFocus = await numbers.evaluateAll((all) => (all as HTMLElement[]).map((el) => {
    el.focus();
    return document.activeElement === el;
  }));
  expect(takesFocus).toEqual([false, true]);
  await question(page, 0).focus();
  await page.keyboard.press("Tab");
  await expect(question(page, 1)).toBeFocused();
});

test("the number brings the page into view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await question(page, 1).click();
  const article = page.getByRole("article", { name: BEDS });
  await question(page, 0).evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 100, behavior: "instant" }));
  await expect(article).not.toBeInViewport({ ratio: 0.9 });
  await sourceNumber(page).click();
  await expect(article).toBeInViewport({ ratio: 0.9 });
});

test("page is readable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const index of [0, 1]) {
    await question(page, index).click();
    const smallest = await hero(page).getByRole("article").evaluate((article) => {
      const sizes = [...article.querySelectorAll("*")]
        .filter((el) => [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))
        .map((el) => parseFloat(getComputedStyle(el).fontSize));
      return Math.min(...sizes);
    });
    expect(smallest).toBeGreaterThanOrEqual(14);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  }
});

for (const [width, height] of [[1440, 900], [375, 812]]) {
  test(`hero fits without its fonts at ${width}px`, async ({ page }) => {
    await page.route("**/*.woff2", (route) => route.abort());
    await page.setViewportSize({ width, height });
    await page.reload();
    const article = hero(page).getByRole("article");
    await expect(article).toBeVisible();
    await expect.poll(() => hero(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const paper = (await article.boundingBox())!;
    expect(title.x + title.width <= paper.x || title.y + title.height <= paper.y).toBe(true);
  });
}

for (const width of [961, 1024, 1181, 1280]) {
  test(`page is whole beside the questions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload(); // now no flight is running
    const paper = (await hero(page).locator(".lp-page").boundingBox())!;
    const questions = (await hero(page).locator(".lp-questions").boundingBox())!;
    expect(paper.x + paper.width).toBeLessThanOrEqual(width);
    expect(questions.x + questions.width).toBeLessThanOrEqual(paper.x);
  });
}

test("nothing moves by itself", async ({ page }) => {
  await question(page, 1).click();
  const endless = () => hero(page).evaluate((el) => el.getAnimations({ subtree: true }).filter((animation) => animation.effect!.getTiming().iterations === Infinity).length);
  expect(await endless()).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await question(page, 0).click();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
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
