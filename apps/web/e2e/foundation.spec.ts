import { expect, test } from "@playwright/test";
import { mockApi } from "./mock.ts";

test("Tailwind text utilities work on buttons", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/members");
  const tab = page.getByRole("tab", { name: "Mã mời" }); // declares text-sm font-semibold
  await expect(tab).toHaveCSS("font-size", "14px");
  await expect(tab).toHaveCSS("font-weight", "600");
});
