import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNT, FLOATS, FORMATIONS, LOGO, pageIndex, type SceneName, type View } from "../src/components/landing/stage/formations.ts";

const view: View = { halfWidth: 5, halfHeight: 3.1, wide: true, cited: 24, focus: [1, 0, 0], asking: 0, turned: 0, gust: 0 };

function place(scene: SceneName, index: number, change: Partial<View> = {}, time = 3): Float32Array {
  const out = new Float32Array(FLOATS);
  FORMATIONS[scene](index, time, { ...view, ...change }, out);
  return out;
}

test("the cited pages are the ones the samples name", () => {
  assert.equal(COUNT, 282);
  assert.equal(pageIndex("law"), 24); // page 25 of the first document
  assert.equal(pageIndex("report"), 188 + 69 + 14); // page 15 of the third
});

test("every page has a finite place, a unit turn and a size in every formation", () => {
  for (const wide of [true, false]) for (const scene of Object.keys(FORMATIONS) as SceneName[]) {
    for (let index = 0; index < COUNT; index++) {
      const out = place(scene, index, { wide });
      assert.ok(out.every(Number.isFinite), `${scene} ${index}`);
      assert.ok(Math.abs(Math.hypot(out[3], out[4], out[5], out[6]) - 1) < 1e-4, `${scene} ${index}`);
      assert.ok(out[7] > 0 && out[8] > 0);
    }
  }
});

test("only the cited page is marked on the wall", () => {
  assert.deepEqual(Array.from({ length: COUNT }, (_, index) => index).filter((index) => place("wall", index)[12] > 0), [24]);
});

test("the pages of three organizations never touch", () => {
  const spans = [0, 1, 2].map((organization) => {
    const xs = Array.from({ length: 94 }, (_, page) => place("vaults", organization * 94 + page, { focus: [0, 0, 0] }));
    return [Math.min(...xs.map((out) => out[0] - out[7] / 2)), Math.max(...xs.map((out) => out[0] + out[7] / 2))];
  });
  assert.ok(spans[0][1] < spans[1][0] && spans[1][1] < spans[2][0], JSON.stringify(spans));
});

test("the logo uses almost every page", () => {
  assert.ok(LOGO.length <= COUNT && LOGO.length > COUNT * 0.9, String(LOGO.length)); // 256 of 282
});
