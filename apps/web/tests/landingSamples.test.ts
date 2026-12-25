import assert from "node:assert/strict";
import { test } from "node:test";
import { LANDING_PAGES } from "../src/content/landingPages.ts";
import { LANDING_SAMPLES } from "../src/content/landingSamples.ts";

test("samples match their pages", () => {
  const [law, beds, urea] = LANDING_SAMPLES;
  assert.equal(LANDING_SAMPLES.length, 3);
  for (const { answer, source } of [law, beds]) {
    assert.deepEqual([...new Set(answer.match(/\[\[\d+\]\]/g))], ["[[1]]"]);
    assert.ok(source);
  }
  assert.equal(law.source!.book, "law");
  assert.equal(law.source!.page, 25);
  assert.match(law.source!.passages[law.source!.cited], /Điều 34/);
  assert.equal(beds.source!.book, "report");
  assert.equal(beds.source!.page, 15);
  assert.match(beds.source!.passages[beds.source!.cited], /6\.650/);
  assert.equal(urea.source, null);
  assert.equal(urea.answer, "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.");
  assert.doesNotMatch(JSON.stringify(LANDING_SAMPLES), /\*\*|_/);
});

test("every word of an answer has its entry on the page", () => {
  for (const { answer, source } of LANDING_SAMPLES) {
    if (!source) continue;
    const document = LANDING_PAGES.documents.find(({ name }) => name === source.book)!;
    assert.ok("cited" in document);
    assert.equal(document.cited.page, source.page);
    const words = answer.split(/\[\[\d+\]\]/).flatMap((part) => part.split(/(?<=\D)\s+|\s+(?=\D)/)).filter(Boolean);
    assert.equal(document.cited.words.length, words.length);
    const passage = source.passages[source.cited].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    words.forEach((word, index) => {
      if (document.cited.words[index]) assert.ok(passage.includes(word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")), word);
    });
  }
});
