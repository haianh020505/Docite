import { expect, test, type Page } from "@playwright/test";
import { document, documentList, invite, member, message, mockApi } from "./mock.ts";

const SIGNED_OUT = { status: 401, json: { detail: "x" } };
const OK = { json: { message: "ok" } };
const focusIsLost = (page: Page) => page.evaluate(() => globalThis.document.activeElement === globalThis.document.body);

test("recovery keeps the focus at every step", async ({ page }) => {
  let codeOk = false;
  await mockApi(page, {
    "POST /v1/auth/refresh": SIGNED_OUT,
    "POST /v1/auth/forgot-password": OK,
    "POST /v1/auth/forgot-password/verify": () => (codeOk ? { json: { recovery_proof: "proof" } } : { status: 400, json: { detail: "Mã không đúng." } }),
    "POST /v1/auth/reset-password": OK,
  });
  await page.goto("/auth");
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await expect(page.getByLabel("Email tài khoản")).toBeFocused();
  await page.getByRole("button", { name: "Quay lại đăng nhập" }).click();
  await expect(page.locator("#login-email")).toBeFocused();
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await page.getByLabel("Email tài khoản").fill("a@congty.vn");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await expect(page.getByLabel("Chữ số 1")).toBeFocused();
  await page.getByLabel("Chữ số 1").fill("123456");
  await page.getByRole("button", { name: "Xác minh mã" }).click();
  await expect(page.getByRole("alert")).toContainText("Mã không đúng.");
  await expect(page.getByLabel("Chữ số 1")).toBeFocused();
  codeOk = true;
  await page.getByRole("button", { name: "Xác minh mã" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tạo mật khẩu mới");
  await expect(page.locator(".docite-auth__form input").first()).toBeFocused();
  await page.locator(".docite-auth__form input").first().fill("mat-khau-moi");
  await page.locator(".docite-auth__form input").nth(1).fill("mat-khau-moi");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.locator("#login-email")).toBeFocused();
});

test("a failed sign-in leads back to the password", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": SIGNED_OUT, "POST /v1/auth/login": { status: 401, json: { detail: "Email hoặc mật khẩu không đúng." } } });
  await page.goto("/auth");
  await expect(page.locator("#login-email")).not.toBeFocused(); // arriving does not grab the focus
  await page.locator("#login-email").fill("a@congty.vn");
  await page.locator("#login-password").fill("sai-mat-khau");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("#login-password")).toBeFocused();
});

test("deleting keeps the focus near the list", async ({ page }) => {
  await mockApi(page, {
    "GET /v1/documents": { json: documentList(document(), document({ id: "doc-2", filename: "b.pdf" })) }, "DELETE /v1/documents/:id": { status: 204 },
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }, { id: "b", title: "Chat B" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } }, "DELETE /v1/chat/sessions/:id": { status: 204 },
    "GET /v1/members/invites": { json: { items: [invite()] } }, "DELETE /v1/members/invites/:id": { status: 204 },
  });
  await page.goto("/app/documents");
  await page.getByRole("button", { name: "Xóa tài liệu quy-che.pdf" }).locator("visible=true").click();
  await page.getByRole("dialog").getByRole("button", { name: /^Xóa/ }).click();
  await expect(page.getByText(/^Đã xóa tài liệu/)).toBeVisible();
  await expect.poll(() => focusIsLost(page)).toBe(false);

  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Tùy chọn cho Chat B" }).click();
  await page.getByRole("menuitem", { name: "Xóa" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa cuộc trò chuyện" }).click();
  await expect(page.getByRole("button", { name: "Chat B", exact: true })).toHaveCount(0);
  await expect.poll(() => focusIsLost(page)).toBe(false);
});

test("revoking an invite keeps the focus near the list", async ({ page }) => {
  let revoked = false;
  await mockApi(page, { "GET /v1/members/invites": () => ({ json: { items: [invite({ status: revoked ? "revoked" : "active" })] } }), "DELETE /v1/members/invites/:id": () => { revoked = true; return { status: 204 }; } });
  await page.goto("/app/members");
  await page.getByRole("button", { name: "Thu hồi" }).locator("visible=true").click();
  await page.getByRole("dialog").getByRole("button", { name: /Thu hồi/ }).click();
  await expect(page.getByText("Đã thu hồi").locator("visible=true").first()).toBeVisible();
  await expect.poll(() => focusIsLost(page)).toBe(false);
});

test("an answer is read aloud", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
    "POST /v1/chat/sessions/:id/messages": async () => { await wait; return { json: { id: "n", role: "assistant", content: "Ba trăm nghìn đồng.[[1]]", has_source: true, citations: [] } }; },
  });
  await page.goto("/app/chat");
  const region = page.locator(".docite-chat__window > [role=status].sr-only");
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible(); // nothing can be sent before
  await expect(region).toHaveCount(1); // there before anything happens, or its first change is not read
  await expect(region).toHaveText("");
  await page.getByRole("textbox", { name: /^Đặt câu hỏi/ }).fill("Phụ cấp?");
  await page.keyboard.press("Enter");
  await expect(region).toHaveText(/^Đang tìm/);
  release();
  await expect(region).toHaveText("Docite: Ba trăm nghìn đồng.");
});

test("a long question grows and can have lines", async ({ page }) => {
  const sent: string[] = [];
  await page.setViewportSize({ width: 375, height: 812 });
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
    "POST /v1/chat/sessions/:id/messages": (request) => { sent.push(request.postDataJSON().content); return { json: { id: "n", role: "assistant", content: "Có.", has_source: false, citations: [] } }; },
  });
  await page.goto("/app/chat");
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible();
  const field = page.getByRole("textbox", { name: /^Đặt câu hỏi/ });
  await field.fill("Quy chế công tác quy định mức phụ cấp lưu trú cho nhân viên đi công tác nước ngoài là bao nhiêu và ai duyệt?");
  expect(await field.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1); // all of it is visible
  await field.fill("Dòng dài ".repeat(200));
  expect((await field.boundingBox())!.height).toBeLessThanOrEqual(200); // then it scrolls
  await field.fill("Dòng một");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("dòng hai");
  expect(sent).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(() => sent).toEqual(["Dòng một\ndòng hai"]);
  await expect(field).toHaveValue("");
});

test("Enter that ends a composed letter does not send", async ({ page }) => {
  let sent = 0;
  await mockApi(page, { "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } }, "POST /v1/chat/sessions/:id/messages": () => { sent++; return { status: 500 }; } });
  await page.goto("/app/chat");
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible();
  const field = page.getByRole("textbox", { name: /^Đặt câu hỏi/ });
  await field.fill("Phụ cấp");
  await field.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await page.waitForTimeout(150);
  expect(sent).toBe(0);
});

test("every field shows keyboard focus", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(document()) }, "GET /v1/members": { json: { items: [member()] } } });
  const silent: string[] = [];
  const read = async (screen: string) => {
    for (const field of await page.locator("select, input:not([type=file]):not(.sr-only), textarea").locator("visible=true").all()) {
      const look = () => field.evaluate((el) => { const own = getComputedStyle(el), frame = getComputedStyle(el.parentElement!); return [own.borderColor, own.boxShadow, own.outlineStyle, frame.outlineStyle].join(); });
      await page.mouse.move(0, 0);
      await page.evaluate(() => (globalThis.document.activeElement as HTMLElement).blur());
      await page.waitForTimeout(200); // the border fades
      const before = await look();
      await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
      await field.focus();
      await page.waitForTimeout(200);
      if ((await look()) === before) silent.push(`${screen}: ${await field.evaluate((el) => el.ariaLabel || (el as HTMLInputElement).value || el.className)}`);
    }
  };
  for (const path of ["chat", "documents", "members", "settings"]) {
    await page.goto(`/app/${path}`);
    await page.waitForLoadState("networkidle");
    await read(path);
  }
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await read("member list");
  expect(silent).toEqual([]);
});

for (const [width, height] of [[720, 450], [375, 667]]) {
  test(`the bottom menu never covers the focus at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: "reduce" }); // the page jumps, so that it is measured at rest
    await page.setViewportSize({ width, height });
    await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `d${i}`, filename: `t${i}.pdf` }))) }, "GET /v1/members": { json: { items: [member(), member({ id: "u2", email: "b@example.com" }), member({ id: "u3", email: "c@example.com" })] } } });
    const covered: string[] = [];
    for (const path of ["documents", "members", "settings"]) {
      await page.goto(`/app/${path}`);
      await page.waitForLoadState("networkidle");
      if (path === "members") await page.getByRole("tab", { name: "Thành viên" }).click();
      for (let i = 0; i < 32; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(60);
        const name = await page.evaluate(() => {
          const at = globalThis.document.activeElement as HTMLElement;
          const menu = globalThis.document.querySelector(".docite-app__bottom-nav")!;
          if (at === globalThis.document.body || menu.contains(at)) return null;
          const box = at.getBoundingClientRect();
          return box.bottom > menu.getBoundingClientRect().top + 1 && box.height < 200 ? at.ariaLabel || at.innerText || at.className : null;
        });
        if (name) covered.push(`${path}: ${name}`);
      }
    }
    expect(covered).toEqual([]);
  });
}

test("a button that was busy gets the focus back", async ({ page }) => {
  await mockApi(page, {
    "PATCH /v1/auth/profile": { status: 500, json: {} }, "GET /v1/members/invites": { json: { items: [invite()] } },
    "GET /v1/members/invites/:id/code": async () => { await new Promise((resolve) => setTimeout(resolve, 150)); return { json: { code: "MA-MOI" } }; },
    "DELETE /v1/members/invites/:id": { status: 500, json: {} },
  });
  await page.goto("/app/settings");
  const save = page.getByRole("button", { name: "Lưu thay đổi" });
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(save).toBeFocused();

  await page.goto("/app/members");
  const reveal = page.getByRole("button", { name: /^(Xem mã|Ẩn mã)/ }).locator("visible=true").first();
  await reveal.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("MA-MOI").locator("visible=true").first()).toBeVisible();
  await expect(reveal).toBeFocused();

  await page.getByRole("button", { name: "Thu hồi" }).locator("visible=true").click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /Thu hồi/ });
  await confirm.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(confirm).toBeFocused();
});

test("the busy button does not take the focus from someone who went on", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await mockApi(page, { "PATCH /v1/auth/profile": async () => { await wait; return { status: 500, json: {} }; } });
  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await page.getByRole("heading", { level: 1 }).click(); // a click on empty space
  release();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).not.toBeFocused();
});

test("the last page keeps the focus on its button", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `d${i}`, filename: `t${i}.pdf` }))) } });
  await page.goto("/app/documents");
  const next = page.getByRole("button", { name: "Trang sau" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("6–6")).toBeVisible();
  await expect(next).toBeFocused();
  await expect(next).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(page.getByText("6–6")).toBeVisible();
});

test("choosing a conversation on a phone returns to the history button", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockApi(page, { "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }, { id: "b", title: "Chat B" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } } });
  await page.goto("/app/chat");
  const history = page.getByRole("button", { name: "Lịch sử (2)" });
  await history.click();
  await page.getByRole("button", { name: "Chat B", exact: true }).click();
  await expect(history).toBeFocused();
});

test("copying and creating an invite are told", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page, { "GET /v1/members/invites": { json: { items: [invite()] } }, "GET /v1/members/invites/:id/code": { json: { code: "MA-MOI" } }, "POST /v1/members/invites": { status: 201, json: invite({ id: "i2", code: "MA-HAI" }) } });
  await page.goto("/app/members");
  const region = page.locator("[role=status].sr-only");
  await expect(region).toHaveCount(1);
  await page.getByRole("button", { name: /^Sao chép mã/ }).locator("visible=true").first().click();
  await expect(region).toHaveText("Đã sao chép mã mời.");
  await page.getByRole("button", { name: "Tạo mã mời mới" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Tạo mã mời" }).click();
  await expect(region).toHaveText(/^Đã tạo mã mời mới/);
});

test("nothing glides with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const seen = globalThis as unknown as { glides: string[] };
    seen.glides = [];
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) { if (typeof options === "object" && options.behavior === "smooth") seen.glides.push(this.className); return real.call(this, options); };
  });
  await mockApi(page, { "GET /v1/documents": { json: documentList(...Array.from({ length: 6 }, (_, i) => document({ id: `d${i}` }))) }, "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } }, "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } } });
  await page.goto("/app/documents");
  await page.getByRole("button", { name: "Trang sau" }).click();
  expect(await page.evaluate(() => (globalThis as unknown as { glides: string[] }).glides)).toEqual([]);
  await page.goto("/app/chat");
  await expect(page.getByText("Câu trả lời.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { glides: string[] }).glides)).toEqual([]);
});

test("the chosen tab and page stand out in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await mockApi(page);
  await page.goto("/app/members");
  await expect(page.getByRole("tab", { name: "Mã mời" })).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".docite-app__sidebar [aria-current=page]")).toHaveCSS("outline-style", "solid");
  await expect(page.getByRole("tab", { name: "Thành viên" })).toHaveCSS("outline-style", "none");
});
