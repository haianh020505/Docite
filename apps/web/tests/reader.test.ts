import assert from "node:assert/strict";
import { test } from "node:test";
import { copyText, findPassage, splitAnswer, textBlocks } from "../src/lib/reader.ts";
import type { Citation, DocChunk } from "../src/lib/types.ts";

const chunks: DocChunk[] = [
  { index: 0, page: 1, section: null, content: "Mở đầu" },
  { index: 1, page: 2, section: null, content: "Điều 5. Hoàn tiền" },
  { index: 2, page: 4, section: null, content: "Điều 6. Phí" },
];

function cite(value: Partial<Citation>): Citation {
  return { docName: "a.pdf", page: 1, section: "", excerpt: "", ...value };
}

test("splitAnswer separates numbers from text", () => {
  assert.deepEqual(splitAnswer("A [[1]][[2]]. B"), ["A ", 1, 2, ". B"]);
});

test("splitAnswer keeps single brackets as text", () => {
  assert.deepEqual(splitAnswer("Theo [1]."), ["Theo [1]."]);
});

test("findPassage returns the cited chunk when its text is unchanged", () => {
  const citation = cite({ chunkIndex: 1, page: 2, excerpt: "Điều 5. Hoàn tiền" });
  assert.deepEqual(findPassage(chunks, citation), { index: 1, exact: true });
});

test("findPassage follows a passage that moved to another index", () => {
  const citation = cite({ chunkIndex: 0, page: 2, excerpt: "Điều 5. Hoàn tiền" });
  assert.deepEqual(findPassage(chunks, citation), { index: 1, exact: true });
});

test("findPassage matches the short excerpt of an old chat", () => {
  assert.deepEqual(findPassage(chunks, cite({ page: 2, excerpt: "Điều 5." })), { index: 1, exact: true });
});

test("findPassage never highlights the passage now at the old index", () => {
  const citation = cite({ chunkIndex: 1, page: 3, excerpt: "đã cắt lại" });
  assert.deepEqual(findPassage(chunks, citation), { index: 1, exact: false });
});

test("findPassage without an excerpt only goes to the page", () => {
  assert.deepEqual(findPassage(chunks, cite({ page: 1, excerpt: "" })), { index: 0, exact: false });
});

test("findPassage picks the repeated passage nearest to the cited page", () => {
  const repeated: DocChunk[] = [
    { index: 0, page: 2, section: null, content: "Ghi chú: xem phụ lục A" },
    { index: 1, page: 9, section: null, content: "Ghi chú: xem phụ lục B" },
  ];
  assert.deepEqual(findPassage(repeated, cite({ page: 9, excerpt: "Ghi chú:" })), { index: 1, exact: true });
});

test("findPassage does not guess between passages that start alike on the cited page", () => {
  const table: DocChunk[] = [
    { index: 0, page: 1, section: null, content: "Mở đầu" },
    { index: 1, page: 9, section: null, content: "|Tên|Số|\n|A|1|" },
    { index: 2, page: 9, section: null, content: "|Tên|Số|\n|B|2|" },
  ];
  assert.deepEqual(findPassage(table, cite({ page: 9, excerpt: "|Tên|Số|" })), { index: 1, exact: false });
});

test("textBlocks separates a table from the text around it", () => {
  assert.deepEqual(textBlocks("Tiêu đề\n|A|B|\n|---|---|\n|1||\nHết"), [
    { kind: "text", text: "Tiêu đề" },
    { kind: "table", header: ["A", "B"], rows: [["1", ""]] },
    { kind: "text", text: "Hết" },
  ]);
});

test("textBlocks gives a continued table no header", () => {
  assert.deepEqual(textBlocks("|1|2|\n|3|4|"), [
    { kind: "table", header: null, rows: [["1", "2"], ["3", "4"]] },
  ]);
});

test("textBlocks keeps a header row the chunker cut short in the table", () => {
  assert.deepEqual(textBlocks("| Tên | Tổng s\n| A | 1 |"), [
    { kind: "table", header: null, rows: [["Tên", "Tổng s"], ["A", "1"]] },
  ]);
});

test("textBlocks drops formatting tags left by the extractor", () => {
  assert.deepEqual(textBlocks("<sup>Thương</sup> <mark>mại</mark>"), [{ kind: "text", text: "Thương mại" }]);
});

test("copyText writes numbers in single brackets and lists the sources", () => {
  assert.equal(copyText("A [[1]].", [cite({ page: 3 })]), "A [1].\n\nNguồn:\n[1] a.pdf, Trang 3");
});

test("copyText names a deleted source without its page", () => {
  const deleted = cite({ docName: "Tài liệu đã bị xoá", page: 0, deleted: true });
  assert.equal(copyText("A.", [deleted]), "A.\n\nNguồn:\n[1] Tài liệu đã bị xoá");
});

test("copyText without sources is the answer alone", () => {
  assert.equal(copyText("A.", []), "A.");
});
