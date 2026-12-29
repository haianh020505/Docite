import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./mock.ts";

const LAW = "luat-doanh-nghiep-2020.pdf, trang 25";
const BEDS = "chi-tieu-kinh-te-xa-hoi-2025.pdf, trang 15";
const REFUSAL = "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.";

const hero = (page: Page) => page.locator(".lp-hero");
const question = (page: Page, index: number) => hero(page).locator("button[aria-expanded]").nth(index);
const landed = (page: Page) => hero(page).locator(".lp-page.is-landed");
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

test("the words of the answer come from the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { // every word waits at its start
    const real = Element.prototype.animate;
    Element.prototype.animate = function (...options) {
      const animation = real.apply(this, options);
      animation.pause();
      return animation;
    };
  });
  await page.reload();
  await question(page, 1).click();
  const answer = hero(page).locator(".lp-answer:not([inert]) .lp-answer__text");
  await expect(answer).toHaveText("Năm 2025, toàn tỉnh có tổng cộng 6 650 giường bệnh1.");
  await expect(answer.locator(".lp-word")).toHaveText(["Năm", "2025,", "6 650", "giường", "bệnh"]);
  await expect(landed(page)).toHaveCount(1);
  // One of them starts on the page, right of the text, and ends in its line.
  const word = answer.locator(".lp-word", { hasText: "6 650" });
  const paper = (await hero(page).locator(".lp-print-page").boundingBox())!;
  const start = await word.evaluate((el) => { return el.getBoundingClientRect().x; });
  expect(start).toBeGreaterThan(paper.x);
  await page.evaluate(() => document.getAnimations().forEach((one) => { if (one.timeline instanceof DocumentTimeline) one.finish(); }));
  expect((await word.boundingBox())!.x).toBeLessThan(paper.x);
  await word.hover();
  await expect(hero(page).locator(".lp-print-page__mark.is-active")).toHaveCount(1);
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
  await expect(hero(page).locator(".lp-page.is-landed")).toHaveCount(1); // no flight is left over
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
  const article = page.getByRole("article", { name: BEDS }).locator(".lp-print-page");
  await sourceNumber(page).evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 700, behavior: "instant" }));
  await expect(article).not.toBeInViewport({ ratio: 0.9 });
  await sourceNumber(page).click();
  await expect(article).toBeInViewport({ ratio: 0.9 });
});

test("the source stays when its number pushes the answer off a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await sourceNumber(page).scrollIntoViewIfNeeded();
  await expect(landed(page)).toHaveCount(1);
  await sourceNumber(page).click();
  await expect(landed(page)).toHaveCount(1);
  await expect(page.getByRole("article", { name: LAW }).locator(".lp-print-page")).toBeInViewport({ ratio: 0.8 });
});

test("a question asked again is told again", async ({ page }) => {
  await expect(landed(page)).toHaveCount(1);
  await question(page, 2).click();
  const early = await question(page, 0).evaluate(async (el: HTMLElement) => {
    el.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return document.querySelectorAll(".lp-page.is-landed").length;
  });
  expect(early).toBe(0);
  await expect(landed(page).getByRole("article", { name: LAW })).toHaveCount(1);
});

test("the last question wins while a page is flying", async ({ page }) => {
  await withPages(page);
  for (const index of [1, 2, 0, 1]) await question(page, index).click();
  await expect(landed(page).getByRole("article", { name: BEDS })).toHaveCount(1);
  await expect(hero(page).getByRole("article")).toHaveCount(1);
  await expect(openQuestions(page)).toHaveText("Năm 2025 toàn tỉnh có bao nhiêu giường bệnh?");
});

test("page is readable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const index of [0, 1]) {
    await question(page, index).click();
    const smallest = await page.evaluate(() => {
      const sizes = [...document.querySelectorAll("#root *")]
        .filter((el) => [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))
        .map((el) => parseFloat(getComputedStyle(el).fontSize));
      return Math.min(...sizes);
    });
    expect(smallest).toBeGreaterThanOrEqual(14);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  }
});

/** The test browser has no graphics card, and the page would then leave the pages out. */
async function withPages(page: Page) {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (type: string, options?: object) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      return real.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.reload();
  await expect(page.locator(".lp-stage .is-ready")).toBeAttached({ timeout: 15_000 });
}

/** One flat colour compresses to almost nothing, 282 pages do not. */
async function picture(page: Page) {
  const { width, height } = page.viewportSize()!;
  return page.screenshot({ clip: { x: width / 2, y: 80, width: width / 2, height: height * 0.3 } });
}

test("the pages are drawn behind the text", async ({ page }) => {
  await withPages(page);
  await expect(landed(page)).toHaveCount(1);
  expect((await picture(page)).length).toBeGreaterThan(40_000);
});

test("the source shows without WebGL", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.reload();
  await expect(landed(page)).toHaveCount(1);
  await question(page, 1).click();
  await expect(landed(page).getByRole("article", { name: BEDS })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dừng chuyển động" })).toHaveCount(0);
});

test("the source shows while the pictures load", async ({ page }) => {
  await page.route("**/*.webp", () => {}); // never answers
  await page.reload();
  await expect(landed(page)).toHaveCount(1);
});

test("motion can be stopped", async ({ page }) => {
  await withPages(page);
  await expect(landed(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Dừng chuyển động" }).click();
  await page.mouse.move(5, 5);
  await expect(page.getByRole("button", { name: "Cho trang giấy chuyển động" })).toBeVisible();
  await expect.poll(async () => { // comes to rest
    const before = await picture(page);
    await page.waitForTimeout(400);
    return before.equals(await picture(page));
  }, { timeout: 20_000 }).toBe(true);
});

for (const [width, height] of [[1440, 900], [375, 812]]) {
  test(`hero fits without its fonts at ${width}px`, async ({ page }) => {
    await page.route("**/*.woff2", (route) => route.abort());
    await page.setViewportSize({ width, height });
    await page.reload();
    const article = hero(page).getByRole("article");
    await question(page, 0).evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" })); // the page waits for its answer to be seen
    await expect(landed(page)).toHaveCount(1);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const paper = (await article.boundingBox())!;
    expect(title.x + title.width <= paper.x || title.y + title.height <= paper.y).toBe(true);
  });
}

for (const width of [1101, 1181, 1280]) {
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

test("nothing moves with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withPages(page);
  await expect(landed(page)).toHaveCount(1);
  await question(page, 1).click();
  await expect(landed(page)).toHaveCount(1);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.waitForTimeout(500);
  const before = await picture(page);
  await page.waitForTimeout(500);
  expect(before.equals(await picture(page))).toBe(true);
  await expect(page.getByRole("button", { name: "Dừng chuyển động" })).toHaveCount(0);
});

const header = (page: Page) => page.getByRole("banner");
const menu = (page: Page) => page.locator("#lp-menu");

test("links go where they say", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // the jump itself is not under test
  const nav = header(page).getByRole("navigation");
  for (const [name, id] of [["Cách hoạt động", "cach-hoat-dong"], ["Dữ liệu tách riêng", "du-lieu-tach-rieng"], ["Câu hỏi thường gặp", "cau-hoi-thuong-gap"]]) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(`/#${id}`);
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "true");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
    const heading = page.locator(`#${id}`).getByRole("heading").first();
    await expect(heading).toBeInViewport();
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual((await header(page).boundingBox())!.height);
  }
  await header(page).getByRole("link", { name: "Docite" }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

  await header(page).getByRole("link", { name: "Gia nhập bằng mã mời" }).click();
  await expect(page).toHaveURL("/auth?tab=invite");
});

test("signed-in visitor goes to the workspace", async ({ page }) => {
  await page.goto("/auth");
  await mockApi(page);
  await page.goto("/app/chat");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => { history.pushState(null, "", "/"); dispatchEvent(new PopStateEvent("popstate")); }); // the session lives in memory only
  await expect(header(page).getByRole("link", { name: "Vào không gian làm việc" })).toHaveAttribute("href", "/app/chat");
  await expect(header(page).getByRole("link", { name: "Đăng nhập" })).toHaveCount(0);
});

test("skip link reaches the content", async ({ page }) => {
  const skip = page.getByRole("link", { name: "Bỏ qua menu" });
  await skip.waitFor({ state: "attached" }); // the load event can come before the first render
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

test("menu ends on screen", async ({ page }) => {
  await page.setViewportSize({ width: 812, height: 375 });
  const toggle = page.getByRole("button", { name: /menu/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const box = (await menu(page).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(375);

  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(toggle).toBeFocused();

  await toggle.click();
  await page.mouse.click(400, 370); // outside
  await expect(menu(page)).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(page).toHaveURL("/");

  await toggle.click();
  await menu(page).getByRole("link", { name: "Dữ liệu tách riêng" }).click();
  await expect(menu(page)).toBeHidden();
  await expect(page).toHaveURL("/#du-lieu-tach-rieng");
  await page.waitForTimeout(100);
  await expect(toggle).not.toBeFocused(); // the next Tab goes on from the section
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Tổ chức A" })).toBeFocused();

  await toggle.click();
  await menu(page).getByRole("link", { name: "Tạo tổ chức" }).click(); // scrolls to it, fails when something covers it
  await expect(page).toHaveURL("/auth?tab=register");
});

test("header stays on one line", async ({ page }) => {
  for (const width of [375, 1024, 1093, 1180, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect((await header(page).boundingBox())!.height).toBeLessThanOrEqual(72);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  }
});

test("steps show real pieces", async ({ page }) => {
  const steps = page.locator("#cach-hoat-dong").getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("Sẵn sàng");
  await expect(steps.nth(1)).toContainText("Hết hạn sau 7 ngày");
  await expect(steps.nth(2)).toContainText("đồng Việt Nam. 1");
});

test("asking another organization finds nothing", async ({ page }) => {
  const section = page.locator("#du-lieu-tach-rieng");
  const chosen = section.getByRole("button", { name: /^Tổ chức A/ });
  await chosen.click();
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect(chosen.locator("svg")).toBeVisible();
  await expect(section.getByRole("button", { name: /^Tổ chức/, pressed: true })).toHaveCount(1);

  const result = section.locator('[aria-live="polite"]');
  await expect(result).toContainText("Quy-che-nhan-su.pdf, trang 12");
  await expect(result).toContainText("không quá 60 ngày");

  await section.getByRole("button", { name: "Hỏi về tài liệu của Tổ chức B" }).click();
  await expect(result).toContainText(REFUSAL);
  await expect(result).toContainText("Không có nguồn nào phù hợp. Hãy thử hỏi cụ thể hơn hoặc kiểm tra kho tài liệu.");
  await expect(result).toContainText("Không tìm trong kho của Tổ chức B.");
  await expect(result).not.toContainText("trang");
  const danger = await section.evaluate((el) => {
    const probe = el.appendChild(document.createElement("i"));
    probe.style.color = "var(--docite-danger)";
    const red = getComputedStyle(probe).color;
    probe.remove();
    return [...el.querySelectorAll("*")].filter((node) => [getComputedStyle(node).color, getComputedStyle(node).borderTopColor, getComputedStyle(node).backgroundColor].includes(red)).length;
  });
  expect(danger).toBe(0);
});

const SECTIONS = ["cach-hoat-dong", "du-lieu-tach-rieng", "cau-hoi-thuong-gap"];

test("six sections in order", async ({ page }) => {
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    "Ba bước từ tệp PDF đến câu trả lời.",
    "Mỗi tổ chức chỉ thấy tài liệu của mình.",
    "Ai làm được gì trong tổ chức.",
    "Điều cần biết trước khi tải tài liệu lên.",
    "Câu hỏi thường gặp",
    "Tải tài liệu đầu tiên của tổ chức bạn.",
  ]);
});

test("every link goes somewhere", async ({ page }) => {
  const broken = await page.evaluate(() => [...document.querySelectorAll("a")]
    .filter((link) => {
      const href = link.getAttribute("href");
      return !href || (href.startsWith("#") && !document.querySelector(href));
    })
    .map((link) => link.outerHTML));
  expect(broken).toEqual([]);
});

test("section links open directly", async ({ page }) => {
  for (const id of SECTIONS) {
    await page.goto("about:blank");
    await page.goto(`/#${id}`);
    const heading = page.locator(`#${id}`).getByRole("heading").first();
    await expect(heading).toBeInViewport({ ratio: 1 });
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual((await header(page).boundingBox())!.height);
  }
});

test("no internal words", async ({ page }) => {
  const text = await page.evaluate(() => document.querySelector("#root")!.textContent + [...document.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")).join(" "));
  expect(text).not.toMatch(/tenant|RAG|guardrail|vector|HTTP|Admin|Member|truy vấn|scan/);
});

test("focus is never under the header", async ({ page }) => {
  test.slow(); // the test browser draws the pages without a graphics card
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("contentinfo").getByRole("link").last().focus();
  let seen = 0;
  for (; seen < 60; seen++) {
    const place = await page.evaluate(() => {
      const el = document.activeElement!;
      const top = document.querySelector("header")!;
      return { inHeader: top.contains(el), y: el.getBoundingClientRect().top - top.getBoundingClientRect().bottom, name: el.textContent };
    });
    if (place.inHeader) break;
    expect(place.y, place.name ?? "").toBeGreaterThanOrEqual(0);
    await page.keyboard.press("Shift+Tab");
  }
  expect(seen).toBeGreaterThan(15);
  expect(seen).toBeLessThan(60);
});

test("one question is open at a time", async ({ page }) => {
  const faq = page.locator("#cau-hoi-thuong-gap");
  await expect(faq.getByText("Mọi thành viên của tổ chức đều đọc được nội dung")).toBeVisible();
  await faq.getByText("Docite do ai làm?").click();
  await expect(faq.getByText("Bạn xem mã nguồn và liên hệ qua GitHub.")).toBeVisible();
  await expect(faq.getByText("Mọi thành viên của tổ chức đều đọc được nội dung")).toBeHidden();
});

test("unknown address says so", async ({ page }) => {
  await page.goto("/khong-co");
  await expect(page.getByRole("heading", { level: 1, name: "Không có trang này." })).toBeVisible();
  await expect(page.getByText("Địa chỉ có thể đã đổi hoặc gõ nhầm.")).toBeVisible();
  await expect(page).toHaveURL("/khong-co");
  await page.getByRole("link", { name: "Về trang chủ" }).click();
  await expect(page).toHaveURL("/");
});

test("a shared link says what Docite is", async ({ page }) => {
  await expect(page).toHaveTitle("Docite: hỏi tài liệu của tổ chức, mở đúng đoạn làm căn cứ");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", (await page.locator('meta[name="description"]').getAttribute("content"))!);
});

for (const width of [1440, 1280, 768, 375]) {
  test(`text at 200% stays on the page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: "html { font-size: 200%; }" });
    await page.evaluate(() => document.fonts.ready);
    const wrong = await page.evaluate(() => {
      const edge = document.documentElement.clientWidth + 1;
      const outside = [...document.querySelectorAll<HTMLElement>("header *, main *, footer *")]
        .filter((el) => el.checkVisibility() && !el.closest("[aria-hidden=true], .lp-skip, .lp-print-page, .lp-excerpt") && el.getBoundingClientRect().right > edge)
        .map((el) => `${el.innerText.slice(0, 20)} ends at ${Math.round(el.getBoundingClientRect().right)}`);
      const items = [...document.querySelectorAll<HTMLElement>("header a, header button")].filter((el) => el.checkVisibility()).map((el) => ({ name: el.innerText, box: el.getBoundingClientRect() }));
      const touching = items.flatMap((a, i) => items.slice(i + 1).filter((b) => a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1).map((b) => `${a.name} over ${b.name}`));
      return [...outside, ...touching];
    });
    expect(wrong).toEqual([]);
  });
}
