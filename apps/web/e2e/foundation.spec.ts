import { expect, test } from "@playwright/test";
import { borderContrast, contrast } from "./layout.ts";
import { ACCOUNT, MEMBER, document, documentList, invite, member, message, mockApi } from "./mock.ts";

const FIELD = "rgb(18, 36, 108)";
const AQUA = "rgb(133, 206, 209)";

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
  await page.evaluate(() => document.fonts.ready);
  expect([...hosts].filter((host) => /googleapis|gstatic/.test(host))).toEqual([]);
  const faces = await page.evaluate(() => [...document.fonts].map((face) => ({ family: face.family.replaceAll('"', ""), loaded: face.status === "loaded" })));
  expect([...new Set(faces.map(({ family }) => family))]).toEqual(["Be Vietnam Pro", "Be Vietnam Pro Fallback"]);
  expect(faces.some(({ loaded }) => loaded)).toBe(true);
  await expect(page.locator("body")).toHaveCSS("font-family", /^"?Be Vietnam Pro"?,/);
});

test("focus ring shows on the dark sidebar", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/documents");
  const link = page.getByRole("link", { name: "Kho tài liệu", exact: true });
  await page.keyboard.press("Tab"); // keyboard mode, so that focus-visible applies
  await link.focus();
  await expect(link).toHaveCSS("outline-style", "solid");
  await expect(link).toHaveCSS("outline-color", AQUA); // 7.9:1 on the sidebar; the default cobalt has 1.4:1
});

test("the landing page, sign-in and the app share their colours", async ({ page }) => {
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/");
  await expect(page.locator(".lp")).toHaveCSS("background-color", FIELD);
  await expect(page.locator(".lp-hero .lp-btn--solid")).toHaveCSS("background-color", AQUA);
  await page.goto("/auth");
  await expect(page.locator(".docite-auth")).toHaveCSS("background-color", FIELD);
  await mockApi(page);
  await page.goto("/app/documents");
  await expect(page.locator(".docite-app__sidebar")).toHaveCSS("background-color", FIELD);
  await expect(page.locator(".docite-app__sidebar .is-active")).toHaveCSS("color", AQUA);
});

test("text reaches 4.5:1", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page, {
    "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
    "GET /v1/chat/sessions/:id/messages": { json: { items: [message()] } },
    "GET /v1/members": { json: { items: [member(), member({ id: "user-2", email: "b@example.com", display_name: "Trần B", is_active: false })] } },
  });

  await page.goto("/app/chat");
  await page.getByRole("button", { name: "Sao chép câu trả lời" }).click();
  const found: Record<string, number> = { copied: await contrast(page.getByText("Đã chép", { exact: true })) };
  found["chat input"] = await contrast(page.locator(".docite-chat__input"), "::placeholder");
  found["history search"] = await contrast(page.getByPlaceholder("Tìm cuộc trò chuyện…"), "::placeholder");
  await page.goto("/app/documents");
  found["document search"] = await contrast(page.getByPlaceholder("Tìm kiếm theo tên tài liệu…"), "::placeholder");
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  found["member search"] = await contrast(page.getByPlaceholder("Tìm theo tên hoặc email…"), "::placeholder");
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    found[`deactivated name, ${width}px`] = await contrast(page.getByText("Trần B").locator("visible=true"));
    found[`deactivated email, ${width}px`] = await contrast(page.getByText("b@example.com").locator("visible=true"));
  }
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} } });
  await page.goto("/auth");
  found["sign-in email"] = await contrast(page.locator("#login-email"), "::placeholder");

  expect(Object.entries(found).filter(([, ratio]) => ratio < 4.5)).toEqual([]);
});

test("title follows the page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/chat");
  await expect(page).toHaveTitle("Hỏi đáp tài liệu · Docite");
  await page.getByRole("link", { name: "Kho tài liệu", exact: true }).click();
  await expect(page).toHaveTitle("Kho tài liệu · Docite");
  await page.goBack();
  await expect(page).toHaveTitle("Hỏi đáp tài liệu · Docite");
});

for (const width of [320, 360, 375]) {
  test(`bottom menu stays on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page);
    await page.goto("/app/documents");
    const menu = page.getByRole("navigation", { name: "Điều hướng di động" });
    await expect(menu.getByRole("link")).toHaveText(["Hỏi đáp", "Tài liệu", "Thành viên"]);
    await page.evaluate(() => document.fonts.ready);
    const lines = await menu.locator("a span").evaluateAll((labels) => labels.map((label) => { const range = document.createRange(); range.selectNodeContents(label); return range.getClientRects().length; }));
    expect(lines).toEqual([1, 1, 1]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const [role, account] of [["admin", ACCOUNT], ["member", MEMBER]] as const) {
  test(`one scale of type in the app, ${role}`, async ({ page }) => {
    const source = { document_id: "doc-1", filename: "quy-che.pdf", page_number: 4, excerpt: "Phụ cấp.", chunk_index: 0, section_path: "Điều 7" };
    await mockApi(page, {
      "GET /v1/auth/me": { json: account },
      "GET /v1/documents": { json: documentList(document(), document({ id: "doc-2", status: "failed", error_message: "Lỗi đọc tệp." })) },
      "GET /v1/chat/sessions": { json: { items: [{ id: "a", title: "Chat A" }] } },
      "GET /v1/chat/sessions/:id/messages": { json: { items: [message({ id: "q", role: "user", content: "Phụ cấp?" }), message({ content: "Có.[[1]]", sources: [source] }), message({ id: "m2", sources: [source, { deleted: true }] }), message({ id: "m3" })] } },
      "GET /v1/members": { json: { items: [member(), member({ id: "user-2", email: "b@example.com", display_name: "Trần B", role: "member", is_active: false })] } },
      "GET /v1/members/invites": { json: { items: [invite(), invite({ id: "i2", status: "revoked" })] } },
    });
    const odd: string[] = [];
    const read = async (screen: string) => {
      odd.push(...await page.evaluate((screen) => {
        const found: string[] = [];
        const walker = globalThis.document.createTreeWalker(globalThis.document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const owner = walker.currentNode.parentElement!;
          const text = walker.currentNode.textContent!.trim();
          if (!text || !owner.checkVisibility() || owner.closest("[aria-label=Docite], .sr-only, script, style")) continue;
          const { fontSize, fontWeight } = getComputedStyle(owner);
          if (!["12px", "14px", "16px", "24px"].includes(fontSize) || !["400", "600", "700"].includes(fontWeight)) found.push(`${screen}: ${text.slice(0, 30)} ${fontSize} ${fontWeight}`);
        }
        return found;
      }, screen));
    };
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["chat", "documents", "settings", ...(role === "admin" ? ["members"] : [])]) {
        await page.goto(`/app/${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        await read(`${path} ${width}`);
        if (path === "members") {
          await page.getByRole("tab", { name: "Thành viên" }).click();
          await read(`member list ${width}`);
        }
      }
    }
    expect([...new Set(odd)]).toEqual([]);
  });
}

test("buttons share a radius and labels stay round", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(document()) }, "GET /v1/members/invites": { json: { items: [invite()] } } });
  for (const path of ["chat", "documents", "members", "settings"]) {
    await page.goto(`/app/${path}`);
    await page.waitForLoadState("networkidle");
    for (const button of await page.locator(".docite-btn").locator("visible=true").all()) await expect(button).toHaveCSS("border-radius", "10px");
  }
  await page.goto("/app/documents");
  await expect(page.locator(".docite-status").locator("visible=true").first()).toHaveCSS("border-radius", "999px");
});

test("quota is said once, and only to the admin", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(document()) } });
  await page.goto("/app/documents");
  await expect(page.getByText("1,0 / 200 MB")).toBeVisible();
  await expect(page.getByText("200 MB").locator("visible=true")).toHaveCount(1);
  await mockApi(page, { "GET /v1/auth/me": { json: MEMBER }, "GET /v1/documents": { json: documentList(document()) } });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("200 MB")).toHaveCount(0);
  await expect(page.locator(".docite-quota")).toHaveCount(0);
});

test("only the dot of a file in progress moves", async ({ page }) => {
  await mockApi(page, { "GET /v1/documents": { json: documentList(document({ status: "processing" })) } });
  await page.goto("/app/documents");
  const label = page.locator(".docite-status--processing").locator("visible=true");
  await expect(label).toHaveCSS("animation-name", "none"); // a label that fades is unreadable half of the time
  const dot = () => label.evaluate((el) => getComputedStyle(el, "::before").animationName);
  expect(await dot()).not.toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await dot()).toBe("none");
});

test("the edge of every field reaches 3:1", async ({ page }) => {
  const thin: string[] = [];
  const read = async (screen: string) => {
    for (const field of await page.locator("input:not([type=file]):not(.sr-only), textarea, select").locator("visible=true").all()) {
      const box = (await field.evaluate((el) => getComputedStyle(el).borderTopWidth)) === "0px" ? field.locator("..") : field; // a search field whose frame is its label
      const ratio = await borderContrast(box);
      if (ratio < 3) thin.push(`${screen}: ${await field.evaluate((el) => el.ariaLabel || el.id || (el as HTMLInputElement).placeholder)} ${ratio.toFixed(2)}`);
    }
  };
  await mockApi(page, { "GET /v1/documents": { json: documentList(document()) } });
  for (const path of ["chat", "documents", "members", "settings"]) {
    await page.goto(`/app/${path}`);
    await page.waitForLoadState("networkidle");
    await read(path);
  }
  await page.goto("/app/members");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await read("member list");
  await mockApi(page, { "POST /v1/auth/refresh": { status: 401, json: {} }, "POST /v1/auth/forgot-password": { json: { message: "ok" } } });
  await page.goto("/auth?recovery=1");
  await read("recovery");
  await page.getByLabel("Email tài khoản").fill("a@congty.vn");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await expect(page.getByLabel("Chữ số 1")).toBeVisible();
  await read("code");
  expect(thin).toEqual([]);
});
