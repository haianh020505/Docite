import { expect, test } from "@playwright/test";
import { expectOnScreen } from "./layout.ts";
import { invite, member, mockApi } from "./mock.ts";

const CODE = "WmWmWmWmWmWmWmWmWmWmWmWm"; // 24 wide characters, the length of a real code

test("invites fit the screen", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/members/invites": { json: { items: [invite()] } },
    "POST /v1/members/invites": { status: 201, json: invite({ id: "invite-2", code: CODE }) },
  });
  await page.goto("/app/members");
  const create = page.getByRole("button", { name: "Tạo mã mời mới" });
  const revoke = page.getByRole("button", { name: "Thu hồi" }).first();
  async function check(state: string) {
    for (const width of [375, 768, 1024, 1280, 1360, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await test.step(`${state}, ${width}px`, async () => {
        await expectOnScreen(page, create);
        await expectOnScreen(page, revoke);
      });
    }
  }

  await check("hidden code");
  await create.click();
  await page.getByRole("dialog").getByRole("button", { name: "Tạo mã mời" }).click();
  await expect(page.getByText("Mã mời mới:")).toBeVisible();
  await expect(page.getByText("Bạn có thể xem lại hoặc sao chép mã trong 7 ngày.")).toBeVisible();
  await check("code shown");
});

test("member actions fit the screen", async ({ page }) => {
  const email = "nguyen.thi.minh.khai.phong.hanh.chinh@congtykiemthu.example.com";
  await mockApi(page, { "GET /v1/members": { json: { items: [member({ email, display_name: "Nguyễn Thị Minh Khai" })] } } });
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  for (const width of [375, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await test.step(`${width}px`, async () => {
      await expectOnScreen(page, page.getByRole("button", { name: `Thao tác với ${email}` }));
      await expect(page.locator(".docite-role:visible")).toHaveText("Quản trị viên");
    });
  }
});

for (const width of [360, 375]) {
  test(`member filters share a row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page, { "GET /v1/members": { json: { items: [member()] } } });
    await page.goto("/app/members");
    await page.getByRole("tab", { name: "Thành viên" }).click();
    await page.evaluate(() => document.fonts.ready);
    const filters = await page.locator(".docite-filter-bar__select select").evaluateAll((all) => all.map((one) => {
      const free = one.cloneNode(true) as HTMLElement; // the width the label asks for
      free.style.cssText = "position:absolute;width:max-content;max-width:none";
      one.parentElement!.append(free);
      const wanted = free.getBoundingClientRect().width;
      free.remove();
      const box = one.getBoundingClientRect();
      return { top: box.top, cut: Math.round(wanted - box.width) };
    }));
    expect(filters[0].top).toBe(filters[1].top);
    expect(filters.map(({ cut }) => Math.max(cut, 0))).toEqual([0, 0]);
  });
}
