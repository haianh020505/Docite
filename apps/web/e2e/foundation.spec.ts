import { expect, test } from "@playwright/test";
import { mockApi } from "./mock.ts";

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
  await page.evaluate(() => document.fonts.load("400 16px Inter", "Tổ chức"));
  expect([...hosts].filter((host) => /googleapis|gstatic/.test(host))).toEqual([]);
  // check() is also true for a family nobody declares, so the loaded faces are counted too.
  const loaded = await page.evaluate(() => [...document.fonts].filter((face) => face.family.includes("Inter") && face.status === "loaded").length);
  expect(loaded).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.fonts.check("400 16px Inter", "Tổ chức"))).toBe(true);
});

test("focus ring shows on the dark sidebar", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/documents");
  const link = page.getByRole("link", { name: "Kho tài liệu", exact: true });
  await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
  await link.focus();
  await expect(link).toHaveCSS("outline-style", "solid");
  await expect(link).toHaveCSS("outline-color", "rgb(191, 219, 254)"); // 12:1 on the sidebar; the default cobalt has 1.7:1
});
