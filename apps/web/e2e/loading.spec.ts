import { expect, test } from "@playwright/test";
import { held, invite, member, message, mockApi, type Reply } from "./mock.ts";

const EMPTY = /Chưa có (mã mời|thành viên|cuộc trò chuyện)|0 mã đã tạo|\(0\)/;
const chats = (count: number) => ({ json: { items: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, title: `Cuộc ${i}` })) } });

test("loading members is not empty", async ({ page }) => {
  const invites = held({ json: { items: [invite()] } });
  await mockApi(page, { "GET /v1/members/invites": invites.handler, "GET /v1/members": { json: { items: [member()] } } });
  await page.goto("/app/members");
  await expect(page.getByText("Đang tải…").locator("visible=true").first()).toBeVisible();
  await expect(page.getByText(EMPTY)).toHaveCount(0);
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await expect(page.getByText(EMPTY)).toHaveCount(0);
  invites.release();
  await expect(page.getByText("admin@example.com").locator("visible=true").first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Thành viên (1)" })).toBeVisible();
});

test("failed members are not empty", async ({ page }) => {
  await mockApi(page, { "GET /v1/members/invites": "offline" });
  await page.goto("/app/members");
  await expect(page.getByRole("alert")).toContainText("Không thể kết nối máy chủ.");
  await expect(page.getByText(EMPTY)).toHaveCount(0);
  await expect(page.getByText("Đang tải…")).toHaveCount(0);
});

test("a new organization sees that there is no invite yet", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/members");
  await expect(page.getByText("Tạo mã đầu tiên để mời thành viên vào tổ chức.").locator("visible=true")).toBeVisible();
});

test("loading conversations is not empty", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const list = held(chats(1));
  await mockApi(page, { "GET /v1/chat/sessions": list.handler, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } } });
  await page.goto("/app/chat");
  await expect(page.getByRole("complementary", { name: "Lịch sử trò chuyện" }).getByText("Đang tải…")).toBeVisible();
  await expect(page.getByText(EMPTY)).toHaveCount(0);
  await expect(page.getByText("Bắt đầu cuộc trò chuyện mới")).toHaveCount(0);
  list.release();
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible();
});

test("failed conversations are not empty", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, { "GET /v1/chat/sessions": "offline" });
  await page.goto("/app/chat");
  await expect(page.getByRole("alert")).toContainText("Không thể kết nối máy chủ.");
  await expect(page.getByText(EMPTY)).toHaveCount(0);
});

test("only the open conversation is fetched", async ({ page }) => {
  const asked: string[] = [];
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [...(chats(60).json.items), { id: "blank", title: "Cuộc trò chuyện mới" }] } },
    "GET /v1/chat/sessions/:id/messages": (request) => { const id = request.url().split("/").at(-2)!; if (id === "blank") return { json: { items: [] } }; asked.push(id); return { json: { items: [message({ content: `Nội dung ${id}` })] } }; },
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Nội dung s0")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual(["s0"]);
  await expect(page.getByRole("button", { name: "Cuộc trò chuyện mới", exact: true })).toHaveCount(1); // the button above; a conversation without a question is not listed
  await page.getByRole("button", { name: "Cuộc 7", exact: true }).click();
  await expect(page.getByText("Nội dung s7")).toBeVisible();
  await page.getByRole("button", { name: "Cuộc 0", exact: true }).click();
  await expect(page.getByText("Nội dung s0")).toBeVisible();
  expect(asked).toEqual(["s0", "s7"]); // kept, not fetched again
});

test("a conversation that fails to load can be opened again", async ({ page }) => {
  let reply: Reply = "offline";
  await mockApi(page, { "GET /v1/chat/sessions": chats(2), "GET /v1/chat/sessions/:id/messages": (request) => request.url().includes("s1") ? reply : { json: { items: [message()] } } });
  await page.goto("/app/chat");
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cuộc 1", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Không thể kết nối máy chủ.");
  await expect(page.getByText("Bắt đầu cuộc trò chuyện mới")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gửi" })).toBeDisabled();
  reply = { json: { items: [message({ content: "Nội dung cũ" })] } };
  await page.getByRole("button", { name: "Tải lại" }).click();
  await expect(page.getByText("Nội dung cũ")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the last conversation chosen wins", async ({ page }) => {
  const slow = held({ json: { items: [message({ content: "Nội dung chậm" })] } });
  await mockApi(page, { "GET /v1/chat/sessions": chats(3), "GET /v1/chat/sessions/:id/messages": (request) => request.url().includes("s1") ? slow.handler() : { json: { items: [message({ content: "Nội dung nhanh" })] } } });
  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Cuộc 1", exact: true }).click();
  await page.getByRole("button", { name: "Cuộc 2", exact: true }).click();
  await expect(page.getByText("Nội dung nhanh")).toBeVisible();
  slow.release();
  await page.waitForTimeout(200);
  await expect(page.getByText("Nội dung nhanh")).toBeVisible();
  await expect(page.getByText("Nội dung chậm")).toHaveCount(0);
});

test("no connection at the start says so and keeps the page", async ({ page }) => {
  let reply: Reply = "offline";
  await mockApi(page, { "POST /v1/auth/refresh": () => reply });
  await page.goto("/app/documents");
  await expect(page.getByRole("alert")).toContainText("Không thể kết nối máy chủ.");
  await expect(page).toHaveURL("/app/documents");
  reply = { json: { access_token: "token" } };
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kho tài liệu" })).toBeVisible();
});

test("a conversation renamed to the default title stays", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "named", title: "Cuộc trò chuyện mới" }, { id: "broken", title: "Cuộc trò chuyện mới" }, { id: "s0", title: "Cuộc 0" }] } },
    "GET /v1/chat/sessions/:id/messages": (request) => request.url().includes("broken") ? "offline" : { json: { items: [message()] } },
  });
  await page.goto("/app/chat");
  await expect(page.locator(".docite-chat__session")).toHaveText(["Cuộc trò chuyện mới", "Cuộc 0"]);
});
