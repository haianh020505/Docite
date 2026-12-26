import { expect, test, type Page } from "@playwright/test";
import { expectOnScreen } from "./layout.ts";
import { MEMBER, document, documentList, held, mockApi, type Handler, type Reply } from "./mock.ts";

const PROCESSING = { json: documentList(document({ status: "processing" })) };
const READY = { json: documentList(document()) };
const EMPTY = { json: documentList() };

const status = (page: Page) => page.locator(".docite-status:visible");
const fileInput = (page: Page) => page.locator("input[type=file]");
const pdf = (name: string, bytes = 9) => ({ name, mimeType: "application/pdf", buffer: Buffer.alloc(bytes) });

/** Opens the library with a clock the test can move. */
async function open(page: Page, handlers: Record<string, Handler>) {
  await page.clock.install();
  await mockApi(page, handlers);
  await page.goto("/app/documents");
}

/** Counts uploads that reach the server. */
function countUploads(page: Page) {
  const uploads: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && request.url().endsWith("/v1/documents")) uploads.push(request.url()); });
  return uploads;
}

test("upload shows progress and locks", async ({ page }) => {
  const upload = held({ status: 201, json: document({ status: "processing" }) });
  await open(page, { "POST /v1/documents": upload.handler });
  await fileInput(page).setInputFiles(pdf("a.pdf"));
  await expect(page.getByText("Đang tải lên a.pdf…")).toBeVisible();
  await expect(fileInput(page)).toBeDisabled();
  upload.release();
  await expect(page.getByText('Đã tải lên "a.pdf". Trạng thái sẽ tự cập nhật khi xử lý xong.')).toBeVisible();
  await expect(fileInput(page)).toBeEnabled();
});

test("status updates by itself", async ({ page }) => {
  let lists = 0;
  await open(page, { "GET /v1/documents": () => (++lists === 1 ? PROCESSING : READY) });
  await expect(status(page)).toHaveText("Đang xử lý");
  await page.clock.runFor(3000);
  await expect(status(page)).toHaveText("Sẵn sàng");
  const settled = lists;
  await page.clock.runFor(7000);
  expect(lists).toBe(settled);
});

test("polling survives an error", async ({ page }) => {
  const replies: Reply[] = [PROCESSING, { status: 500, json: {} }, READY];
  await open(page, { "GET /v1/documents": () => replies.shift() ?? READY });
  await expect(status(page)).toHaveText("Đang xử lý");
  await page.clock.runFor(3000);
  await expect(page.getByRole("alert")).toBeVisible();
  await page.clock.runFor(3000);
  await expect(status(page)).toHaveText("Sẵn sàng");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("replies slower than the polling still arrive", async ({ page }) => {
  const slow = held(READY);
  let lists = 0;
  await open(page, { "GET /v1/documents": () => { lists += 1; return lists === 1 ? PROCESSING : lists === 2 ? slow.handler() : new Promise<Reply>(() => {}); } });
  await expect(status(page)).toHaveText("Đang xử lý");
  await page.clock.runFor(6000);
  await expect.poll(() => lists).toBe(3);
  slow.release();
  await expect(status(page)).toHaveText("Sẵn sàng");
});

test("late list is ignored", async ({ page }) => {
  const late = held(PROCESSING);
  const after = held(EMPTY); // the late list arrives before the one asked for after the delete
  let lists = 0;
  await open(page, {
    "GET /v1/documents": () => { lists += 1; return lists === 1 ? PROCESSING : lists === 2 ? late.handler() : after.handler(); },
    "DELETE /v1/documents/:id": { status: 204 },
  });
  await expect(status(page)).toBeVisible();
  await page.clock.runFor(3000);
  await expect.poll(() => lists).toBe(2);
  await page.getByRole("button", { name: "Xóa tài liệu quy-che.pdf" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa tài liệu" }).click();
  await expect(page.getByText('Đã xóa tài liệu "quy-che.pdf" và giải phóng 1,0 MB.')).toBeVisible();
  await expect(status(page)).toHaveCount(0);
  const answered = page.waitForResponse("**/v1/documents");
  late.release();
  await answered;
  await page.clock.runFor(100);
  await expect(status(page)).toHaveCount(0);
  after.release();
  await expect(page.getByText("Chưa có tài liệu nào")).toBeVisible();
});

test("upload stays visible when the list fails", async ({ page }) => {
  const replies: Reply[] = [EMPTY, { status: 500, json: {} }];
  await open(page, {
    "GET /v1/documents": () => replies.shift() ?? READY,
    "POST /v1/documents": { status: 201, json: document({ status: "processing" }) },
  });
  await expect(page.getByText("Chưa có tài liệu nào")).toBeVisible();
  await fileInput(page).setInputFiles(pdf("quy-che.pdf"));
  await expect(status(page)).toHaveText("Đang xử lý");
  await page.clock.runFor(3000);
  await expect(status(page)).toHaveText("Sẵn sàng");
});

test("deleted document goes even when the list fails", async ({ page }) => {
  let deleted = false;
  await open(page, {
    "GET /v1/documents": () => (deleted ? { status: 500, json: {} } : READY),
    "DELETE /v1/documents/:id": () => { deleted = true; return { status: 204 }; },
  });
  await page.getByRole("button", { name: "Xóa tài liệu quy-che.pdf" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa tài liệu" }).click();
  await expect(page.getByText(/^Đã xóa tài liệu/)).toBeVisible();
  await expect(status(page)).toHaveCount(0);
});

test("large file is refused without uploading", async ({ page }) => {
  const uploads = countUploads(page);
  await open(page, {});
  await fileInput(page).setInputFiles(pdf("a.pdf", 21 * 1024 * 1024));
  await expect(page.getByRole("alert")).toHaveText("Tệp vượt quá giới hạn 20 MB.");
  expect(uploads).toHaveLength(0);
});

test("several files are refused", async ({ page }) => {
  const uploads = countUploads(page);
  await open(page, {});
  await fileInput(page).waitFor({ state: "attached" });
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    for (const name of ["a.pdf", "b.pdf"]) data.items.add(new File(["%PDF"], name, { type: "application/pdf" }));
    return data;
  });
  await page.locator(".docite-upload").dispatchEvent("drop", { dataTransfer });
  await expect(page.getByRole("alert")).toHaveText("Mỗi lần chỉ tải lên một tệp.");
  expect(uploads).toHaveLength(0);
});

test("loading is not empty", async ({ page }) => {
  await open(page, { "GET /v1/documents": held(EMPTY).handler });
  await expect(page.getByText("Đang tải tài liệu…")).toBeVisible();
  await expect(page.getByText("Không tìm thấy tài liệu")).toHaveCount(0);
});

test("new organization", async ({ page }) => {
  await open(page, {});
  await expect(page.getByText("Chưa có tài liệu nào")).toBeVisible();
  await expect(page.getByText("Tải lên tệp PDF đầu tiên để bắt đầu hỏi đáp.")).toBeVisible();
});

test("new organization, member", async ({ page }) => {
  await open(page, { "GET /v1/auth/me": { json: MEMBER } });
  await expect(page.getByText("Chưa có tài liệu nào")).toBeVisible();
  await expect(page.getByText("Liên hệ quản trị viên để tải tài liệu lên.")).toBeVisible();
});

test("search without a match keeps its text", async ({ page }) => {
  await open(page, { "GET /v1/documents": READY });
  await expect(status(page)).toBeVisible();
  await page.getByRole("textbox", { name: "Tìm kiếm tài liệu" }).fill("không có");
  await expect(page.getByText("Không tìm thấy tài liệu", { exact: true })).toBeVisible();
  await expect(page.getByText("Chưa có tài liệu nào")).toHaveCount(0);
});

test("failed load is not empty", async ({ page }) => {
  await open(page, { "GET /v1/documents": { status: 500, json: {} } });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Chưa có tài liệu nào")).toHaveCount(0);
  await expect(page.getByText("Đang tải tài liệu…")).toHaveCount(0);
});

test("delete is on screen", async ({ page }) => {
  const filename = `${"a".repeat(126)}.pdf`;
  await open(page, {
    "GET /v1/documents": { json: documentList(document({ filename })) },
    "GET /v1/documents/:id/chunks": { json: { items: [{ chunk_index: 0, page_number: 1, section_path: null, content: "Nội dung" }] } },
  });
  const remove = page.getByRole("button", { name: /^Xóa tài liệu a/ });
  for (const width of [375, 768, 1024, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await test.step(`${width}px`, () => expectOnScreen(page, remove));
  }
  await page.getByRole("button", { name: filename, exact: true }).click();
  await expect(page.locator(".docite-reader")).toBeVisible();
  await test.step("1440px with the reader", () => expectOnScreen(page, remove));
});

test("type can be changed on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, { "GET /v1/documents": READY, "PATCH /v1/documents/:id": { json: document({ doc_type: "report" }) } });
  const type = page.getByRole("combobox", { name: "Loại tài liệu của quy-che.pdf" });
  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await type.selectOption("report");
  expect((await patch).postDataJSON()).toEqual({ doc_type: "report" });
  await expect(type).toHaveValue("report");
});
