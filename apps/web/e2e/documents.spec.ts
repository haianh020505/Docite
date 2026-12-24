import { expect, test, type Page } from "@playwright/test";
import { document, documentList, held, mockApi, type Handler, type Reply } from "./mock.ts";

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
  let lists = 0;
  await open(page, {
    "GET /v1/documents": () => { lists += 1; return lists === 1 ? PROCESSING : lists === 2 ? late.handler() : EMPTY; },
    "DELETE /v1/documents/:id": { status: 204 },
  });
  await expect(status(page)).toBeVisible();
  await page.clock.runFor(3000);
  await expect.poll(() => lists).toBe(2);
  await page.getByRole("button", { name: "Xóa tài liệu quy-che.pdf" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa tài liệu" }).click();
  await expect(page.getByText('Đã xóa tài liệu "quy-che.pdf" và giải phóng 1.0 MB.')).toBeVisible();
  await expect(status(page)).toHaveCount(0);
  const answered = page.waitForResponse("**/v1/documents");
  late.release();
  await answered;
  await page.clock.runFor(100);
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
