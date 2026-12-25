import { expect, type Locator, type Page } from "@playwright/test";

/** The page does not scroll sideways, and the control is whole without scrolling sideways inside a box. */
export async function expectOnScreen(page: Page, control: Locator) {
  // Vertical scrolling only: scrollIntoView would also scroll a table sideways and hide the defect.
  await control.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight / 3, behavior: "instant" }));
  await expect(control).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
