import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSize } from "../src/lib/format.ts";

test("formatSize", () => {
  assert.equal(formatSize(809), "1 KB");
  assert.equal(formatSize(40_403), "39 KB");
  assert.equal(formatSize(1_048_575), "1.0 MB");
  assert.equal(formatSize(22_020_105), "21.0 MB");
});
