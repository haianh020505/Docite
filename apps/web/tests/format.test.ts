import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMB, formatSize } from "../src/lib/format.ts";

test("formatSize", () => {
  assert.equal(formatSize(809), "1 KB");
  assert.equal(formatSize(40_403), "39 KB");
  assert.equal(formatSize(1_048_575), "1,0 MB");
  assert.equal(formatSize(22_020_105), "21,0 MB");
});

test("formatMB has one decimal and a Vietnamese comma", () => {
  assert.equal(formatMB(6.3), "6,3");
  assert.equal(formatMB(0), "0,0");
  assert.equal(formatMB(1234.56), "1.234,6");
});
