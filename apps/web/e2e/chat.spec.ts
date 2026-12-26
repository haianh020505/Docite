import { expect, test, type Page } from "@playwright/test";
import { MEMBER, document, documentList, held, message, mockApi, type Handler, type Reply } from "./mock.ts";

const QUESTION = "Phụ cấp công tác là bao nhiêu?";
const ANSWER = "Ba trăm nghìn đồng mỗi ngày.";
const SENT = { json: { id: "answer", role: "assistant", content: ANSWER, has_source: false, citations: [] } };
const WAITING = "Đang tìm kiếm trong tài liệu PDF";

const ask = (id: string, content: string) => message({ id, role: "user", content });
const input = (page: Page) => page.getByRole("textbox", { name: /^Đặt câu hỏi/ });
const inChat = (page: Page) => page.locator(".docite-chat__messages"); // the same words also stand in the region for screen readers
const send = (page: Page) => page.getByRole("button", { name: "Gửi" });
const chat = (page: Page, title: string) => page.getByRole("button", { name: title, exact: true });
const question = (page: Page) => page.locator(".docite-chat__bubble--user", { hasText: QUESTION });

/** Chats A and B with one earlier question each; an answered question is added to its chat. */
async function openChats(page: Page, reply: Handler, more: Record<string, Handler> = {}) {
  const saved: Record<string, unknown[]> = { a: [ask("a1", "Câu cũ của A")], b: [ask("b1", "Câu cũ của B")] };
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }, { id: "b", title: "Chat B" }] } },
    "GET /v1/chat/sessions/:id/messages": (request) => ({ json: { items: saved[request.url().split("/").at(-2)!] } }),
    "POST /v1/chat/sessions/:id/messages": async (request) => {
      const answer: Reply = typeof reply === "function" ? await reply(request) : reply;
      if (answer === SENT) {
        const items = saved[request.url().split("/").at(-2)!];
        items.push(ask(`q${items.length}`, request.postDataJSON().content), message({ id: `r${items.length}`, content: ANSWER }));
      }
      return answer;
    },
    ...more,
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Câu cũ của A")).toBeVisible();
}

test("question shows while waiting", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/documents": { json: documentList(document()) },
    "POST /v1/chat/sessions": { status: 201, json: { id: "new", title: "Cuộc trò chuyện mới" } },
    "POST /v1/chat/sessions/:id/messages": held(SENT).handler,
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Bắt đầu cuộc trò chuyện mới")).toBeVisible();
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(question(page)).toBeVisible();
  await expect(inChat(page).getByText(WAITING)).toBeVisible();
  await expect(page.getByText("Bắt đầu cuộc trò chuyện mới")).toBeHidden();
});

test("failed question returns to the input", async ({ page }) => {
  const earlier = Array.from({ length: 8 }, (_, i) => message({ id: `m${i}`, role: i % 2 ? "assistant" : "user", content: `Tin nhắn ${i}. ${"Nội dung dài. ".repeat(20)}` }));
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
    "GET /v1/chat/sessions/:id/messages": { json: { items: earlier } },
    "POST /v1/chat/sessions/:id/messages": "offline",
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Tin nhắn 7.")).toBeVisible();
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Không thể kết nối máy chủ.");
  await expect(page.getByRole("alert")).toBeInViewport();
  await expect(input(page)).toHaveValue(QUESTION);
  await expect(question(page)).toHaveCount(0);
});

test("retry clears the error", async ({ page }) => {
  let online = false;
  await openChats(page, () => (online ? SENT : "offline"));
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  online = true;
  await input(page).press("Enter");
  await expect(inChat(page).getByText(ANSWER)).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(question(page)).toHaveCount(1);
});

test("failed conversation list does not look like a failed question", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/chat/sessions": { status: 500, json: {} },
    "GET /v1/chat/sessions/:id/messages": { json: { items: [ask("q", QUESTION), message({ content: ANSWER })] } },
    "POST /v1/chat/sessions": { status: 201, json: { id: "new", title: "Cuộc trò chuyện mới" } },
    "POST /v1/chat/sessions/:id/messages": SENT,
  });
  await page.goto("/app/chat");
  await expect(page.getByRole("alert")).toBeVisible();
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(inChat(page).getByText(ANSWER)).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("retry reuses the new conversation", async ({ page }) => {
  let created = 0;
  await mockApi(page, {
    "POST /v1/chat/sessions": () => ({ status: 201, json: { id: `new-${++created}`, title: "Cuộc trò chuyện mới" } }),
    "POST /v1/chat/sessions/:id/messages": "offline",
  });
  await page.goto("/app/chat");
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(input(page)).toHaveValue(QUESTION);
  const retried = page.waitForRequest((request) => request.url().includes("/messages") && request.method() === "POST");
  await input(page).press("Enter");
  await retried;
  await expect(input(page)).toHaveValue(QUESTION);
  expect(created).toBe(1);
});

test("answer survives a failed reload", async ({ page }) => {
  let sent = false;
  await openChats(page, () => { sent = true; return SENT; }, {
    "GET /v1/chat/sessions/:id/messages": () => (sent ? { status: 500, json: {} } : { json: { items: [ask("a1", "Câu cũ của A")] } }),
  });
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(inChat(page).getByText(ANSWER)).toBeVisible();
  await expect(question(page)).toHaveCount(1);
  await expect(input(page)).toHaveValue("");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("failure returns to its own conversation", async ({ page }) => {
  const reply = held("offline");
  await openChats(page, reply.handler);
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await chat(page, "Chat B").click();
  await input(page).fill("nháp B");
  reply.release();
  await expect(send(page)).toBeEnabled(); // the wait is over
  await expect(input(page)).toHaveValue("nháp B");
  await expect(page.getByRole("alert")).toBeHidden();
  await chat(page, "Chat A").click();
  await expect(input(page)).toHaveValue(QUESTION);
  await expect(page.getByRole("alert")).toBeVisible();
});

test("other conversations wait without a spinner", async ({ page }) => {
  const reply = held(SENT);
  await openChats(page, reply.handler);
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(inChat(page).getByText(WAITING)).toBeVisible();
  await chat(page, "Chat B").click();
  await input(page).fill("nháp B");
  await expect(inChat(page).getByText(WAITING)).toBeHidden();
  await expect(send(page)).toBeDisabled();
  await expect(page.getByText("Đang chờ câu trả lời ở cuộc trò chuyện khác.")).toBeVisible();
  reply.release();
  await expect(send(page)).toBeEnabled();
  await expect(chat(page, "Chat B")).toHaveAttribute("aria-pressed", "true");
  await chat(page, "Chat A").click();
  await expect(inChat(page).getByText(ANSWER)).toBeVisible();
});

test("focus stays in the input", async ({ page }) => {
  await openChats(page, SENT);
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(inChat(page).getByText(ANSWER)).toHaveCount(1);
  await expect(input(page)).toBeFocused();
  await input(page).fill("Câu tiếp theo");
  await send(page).click();
  await expect(inChat(page).getByText(ANSWER)).toHaveCount(2);
  await expect(input(page)).toBeFocused();
});

test("long question is not cut", async ({ page }) => {
  await openChats(page, SENT);
  await input(page).fill("a".repeat(2001));
  await expect(input(page)).toHaveValue("a".repeat(2001));
  await expect(send(page)).toBeDisabled();
  await expect(page.getByText("Câu hỏi dài 2001/2000 ký tự. Hãy rút gọn trước khi gửi.")).toBeVisible();
});

test("late conversation list does not replace a new question", async ({ page }) => {
  const list = held({ json: { items: [{ id: "old", title: "Chat cũ" }] } });
  await mockApi(page, {
    "GET /v1/chat/sessions": list.handler,
    "GET /v1/chat/sessions/:id/messages": { json: { items: [ask("o1", "Câu cũ")] } },
    "POST /v1/chat/sessions": { status: 201, json: { id: "new", title: "Cuộc trò chuyện mới" } },
    "POST /v1/chat/sessions/:id/messages": held(SENT).handler,
  });
  await page.goto("/app/chat");
  await input(page).fill(QUESTION);
  await input(page).press("Enter");
  await expect(question(page)).toBeVisible();
  list.release();
  await expect(chat(page, "Chat cũ")).toBeVisible();
  await expect(question(page)).toBeVisible();
});

const SOURCE = { document_id: "d1", filename: "quy-che.pdf", page_number: 4, excerpt: "Đoạn nguồn.", chunk_index: 2, section_path: "" };
const NO_SOURCE = "Không có nguồn nào phù hợp. Hãy thử hỏi cụ thể hơn hoặc kiểm tra kho tài liệu.";

test("answer keeps its lines", async ({ page }) => {
  await openChats(page, SENT, {
    "GET /v1/chat/sessions/:id/messages": { json: { items: [ask("a1", "Câu cũ của A"), message({ content: "- Miền Bắc\n- Miền Trung\n- Miền Nam" })] } },
  });
  const lines = await page.getByText("Miền Trung").evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
  expect(Math.round(lines)).toBe(3);
});

test("answer without sources says so", async ({ page }) => {
  await openChats(page, SENT, {
    "GET /v1/chat/sessions/:id/messages": { json: { items: [ask("a1", "Câu cũ của A"), message({ id: "with", content: "Có nguồn.", sources: [SOURCE] }), message({ id: "without", content: "Không rõ." })] } },
  });
  const bubble = (text: string) => page.locator(".docite-chat__bubble", { hasText: text });
  await expect(bubble("Không rõ.")).toContainText(NO_SOURCE);
  await expect(bubble("Có nguồn.")).not.toContainText(NO_SOURCE);
  await expect(bubble("Câu cũ của A")).not.toContainText(NO_SOURCE);
});

test("history is behind a button on a tablet", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openChats(page, SENT);
  const history = page.getByRole("button", { name: "Lịch sử (2)" });
  await expect(history).toHaveAttribute("aria-expanded", "false");
  await expect(chat(page, "Chat B")).toBeHidden();
  await expect(input(page)).toBeInViewport();
  await history.click();
  await expect(history).toHaveAttribute("aria-expanded", "true");
  await chat(page, "Chat B").click();
  await expect(page.getByText("Câu cũ của B")).toBeVisible();
  await expect(chat(page, "Chat B")).toBeHidden();

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(chat(page, "Chat B")).toBeVisible();
  await expect(history).toBeHidden();
});

test("chat without documents", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(document({ status: "processing" })) } });
  await page.goto("/app/chat");
  await expect(page.getByText("Kho chưa có tài liệu sẵn sàng.")).toBeVisible();
  await page.getByRole("link", { name: "Tải tài liệu lên" }).click();
  await expect(page).toHaveURL("/app/documents");
});

test("chat without documents, member", async ({ page }) => {
  await mockApi(page, { "GET /v1/auth/me": { json: MEMBER } });
  await page.goto("/app/chat");
  await expect(page.getByText("Kho chưa có tài liệu sẵn sàng.")).toBeVisible();
  await expect(page.getByText("Liên hệ quản trị viên để tải tài liệu lên.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Tải tài liệu lên" })).toHaveCount(0);
});

for (const width of [320, 360, 375]) {
  test(`send button stays in the chat at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openChats(page, SENT);
    await input(page).fill("Phụ cấp công tác ".repeat(20));
    const form = (await page.locator(".docite-chat__composer form").boundingBox())!;
    const button = (await send(page).boundingBox())!;
    expect(button.x + button.width).toBeLessThanOrEqual(form.x + form.width + 0.5);
  });
}

test("history icons keep their size", async ({ page }) => {
  const title = "Quy trình xin nghỉ phép dài ngày của nhân viên chính thức";
  await openChats(page, SENT, { "GET /v1/chat/sessions": { json: { items: [{ id: "a", title }] } } });
  expect((await chat(page, title).locator("svg").boundingBox())!.width).toBeCloseTo(14, 1);
});

test("history search shows focus", async ({ page }) => {
  await openChats(page, SENT);
  await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
  await page.getByRole("textbox", { name: "Tìm kiếm cuộc trò chuyện" }).focus();
  await expect(page.locator(".docite-chat__history-search")).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".docite-chat__history-search")).toHaveCSS("outline-width", "2px");
});

test("a long link stays in its bubble on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openChats(page, SENT, { "GET /v1/chat/sessions/:id/messages": { json: { items: [ask("a1", "Câu cũ của A"), message({ content: `https://congty.vn/${"tai-lieu-noi-bo-".repeat(8)}.pdf`.replaceAll("-", "_") })] } } });
  const bubble = page.locator(".docite-chat__bubble").last();
  expect(await bubble.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
