import { expect, type Locator, type Page } from "@playwright/test";

/** The page does not scroll sideways, and the control is whole without scrolling sideways inside a box. */
export async function expectOnScreen(page: Page, control: Locator) {
  // Vertical scrolling only: scrollIntoView would also scroll a table sideways and hide the defect.
  await control.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight / 3, behavior: "instant" }));
  await expect(control).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

/** WCAG contrast of a text against what is behind it. Gradients are not read: they count as the solid colour under them. */
export async function contrast(control: Locator, pseudo?: "::placeholder"): Promise<number> {
  return control.evaluate((element, pseudo) => {
    const context = globalThis.document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (color: string, alpha = 1) => {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node);
    const text = getComputedStyle(element, pseudo);
    paint("#fff");
    for (const node of chain) paint(getComputedStyle(node).backgroundColor);
    const behind = luminance();
    const opacity = chain.reduce((total, node) => total * Number(getComputedStyle(node).opacity), pseudo ? Number(text.opacity) : 1);
    paint(text.color, opacity);
    const front = luminance();
    return (Math.max(front, behind) + 0.05) / (Math.min(front, behind) + 0.05);
  }, pseudo);
}

/** WCAG contrast of a control's border against the surface around the control. */
export async function borderContrast(control: Locator): Promise<number> {
  const border = await control.evaluate((element) => {
    const context = globalThis.document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const luminance = () => {
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const paint = (color: string) => { context.fillStyle = color; context.fillRect(0, 0, 1, 1); };
    paint("#fff");
    const chain: Element[] = [];
    for (let node = element.parentElement; node; node = node.parentElement) chain.unshift(node);
    for (const node of chain) paint(getComputedStyle(node).backgroundColor);
    const around = luminance();
    paint(getComputedStyle(element).borderTopColor);
    const line = luminance();
    return (Math.max(line, around) + 0.05) / (Math.min(line, around) + 0.05);
  });
  return border;
}
