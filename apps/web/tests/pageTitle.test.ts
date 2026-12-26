import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageTitle } from "../src/lib/pageTitle.ts";

test("pageTitle names every page", () => {
  assert.equal(pageTitle("/"), "Docite: hỏi tài liệu của tổ chức, mở đúng đoạn làm căn cứ");
  assert.equal(pageTitle("/auth"), "Đăng nhập hoặc tạo tổ chức · Docite");
  assert.equal(pageTitle("/app/chat"), "Hỏi đáp tài liệu · Docite");
  assert.equal(pageTitle("/app/documents"), "Kho tài liệu · Docite");
  assert.equal(pageTitle("/app/members"), "Thành viên và mã mời · Docite");
  assert.equal(pageTitle("/app/settings"), "Cài đặt tài khoản · Docite");
  assert.equal(pageTitle("/app/chat/"), "Hỏi đáp tài liệu · Docite"); // the router opens the same page
  assert.equal(pageTitle("/khong-co"), "Không có trang này · Docite");
});

test("the landing title is the one in index.html", () => {
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes(`<title>${pageTitle("/")}</title>`));
});
