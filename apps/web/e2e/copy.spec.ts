import { expect, test } from "@playwright/test";
import { ACCOUNT, MEMBER, document, documentList, invite, member, message, mockApi } from "./mock.ts";

const NAMED = { "GET /v1/documents": { json: documentList(document()) },
  "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Phụ cấp công tác" }] } },
  "GET /v1/chat/sessions/:id/messages": { json: { items: [message({ id: "q", role: "user", content: "Phụ cấp bao nhiêu?" }), message()] } },
  "GET /v1/members": { json: { items: [member({ email: "khai@congty.vn", display_name: "Nguyễn Thị Khai" }), member({ id: "u2", email: "binh@congty.vn", display_name: "Trần Bình", role: "member" })] } },
  "GET /v1/members/invites": { json: { items: [invite(), invite({ id: "i2", role: "admin", created_at: null })] } } };

for (const [role, account] of [["admin", ACCOUNT], ["member", MEMBER]] as const) {
  test(`no internal words in the app, ${role}`, async ({ page }) => {
    await mockApi(page, { ...NAMED, "GET /v1/auth/me": { json: { ...account, user: { ...account.user, email: "khai@congty.vn", display_name: "Nguyễn Thị Khai" } } } });
    for (const path of ["chat", "documents", "settings", ...(role === "admin" ? ["members"] : [])]) {
      await page.goto(`/app/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle"); // the lists are filled
      const read = async (screen: string) => {
        await test.step(screen, async () => {
          const text = await page.locator("body").innerText();
          const fields = await page.locator("input").evaluateAll((all) => all.map((one) => `${(one as HTMLInputElement).value} ${(one as HTMLInputElement).placeholder}`).join("\n"));
          expect(`${text}\n${fields}`).not.toMatch(/\bRAG\b|workspace|\bAdmin\b|\bMember\b|—/i);
          const shouting = await page.locator("body *").evaluateAll((all) => all.filter((one) => getComputedStyle(one).textTransform === "uppercase").map((one) => one.className));
          expect(shouting).toEqual([]);
        });
      };
      await read(path);
      if (path === "members") {
        await page.getByRole("tab", { name: "Thành viên" }).click();
        await read("member list");
        await page.getByRole("button", { name: "Thao tác với binh@congty.vn" }).locator("visible=true").click();
        await read("member menu");
        await page.getByRole("menuitem", { name: "Cho làm quản trị viên" }).click();
        await read("role dialog");
      }
    }
  });
}

test("the chat says that answers can be wrong", async ({ page }) => {
  await mockApi(page, NAMED);
  await page.goto("/app/chat");
  await expect(page.getByText("Câu trả lời có thể sai. Bấm số để mở nguồn và kiểm tra.")).toBeVisible();
});

test("who speaks is told without colour", async ({ page }) => {
  await mockApi(page, NAMED);
  await page.goto("/app/chat");
  const messages = page.locator(".docite-chat__message");
  await expect(messages.nth(0)).toContainText(/^Bạn:/);
  await expect(messages.nth(1)).toContainText(/^Docite:/);
});

test("a member without a name is listed once", async ({ page }) => {
  await mockApi(page, { "GET /v1/members": { json: { items: [member({ email: "binh@congty.vn", display_name: null })] } } });
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await expect(page.getByText("binh@congty.vn", { exact: true }).locator("visible=true")).toHaveCount(1);
});
