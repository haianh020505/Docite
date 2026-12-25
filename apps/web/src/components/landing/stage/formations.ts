import { LANDING_PAGES } from "../../../content/landingPages.ts";

/** Every shape the pages of the landing page can take. Pure math: no DOM and no WebGL here. */

export const COUNT = LANDING_PAGES.count;
/** Per page: x y z, turn (quaternion x y z w), width height bend light, tint mark. */
export const FLOATS = 13;
/** How long a page flies from the storm to the hero. */
export const FLIGHT_SECONDS = 1.6;
const TAU = Math.PI * 2;

export interface View {
  /** Half of the world that is visible at depth 0. */
  halfWidth: number;
  halfHeight: number;
  /** Text on the left and pages on the right; otherwise the pages take the middle. */
  wide: boolean;
  /** Index of the page whose passage is marked. */
  cited: number;
  /** How much each of the three organizations is in front, 0 to 1. */
  focus: readonly number[];
  /** 1 while the question is about another organization. */
  asking: number;
  /** 0 to 1: the pages show their blank backs, because nothing was found. */
  turned: number;
  /** 0 to 1: a gust that widens the storm. */
  gust: number;
}

export type Formation = (index: number, time: number, view: View, out: Float32Array) => void;

/** Six fixed random numbers per page, the same on every visit. */
const RANDOM = (() => {
  let seed = 20201;
  return Float32Array.from({ length: COUNT * 6 }, () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
})();
export const random = (index: number, which: number) => RANDOM[index * 6 + which];

const LANDSCAPE = new Set<number>(LANDING_PAGES.landscape);

/** Which document a page belongs to, its number from 0 and the length of the document. */
const PLACE = LANDING_PAGES.documents.flatMap(({ pages }, document) =>
  Array.from({ length: pages }, (_, page) => ({ document, page, pages })));

export function pageIndex(name: "law" | "report"): number {
  const documents = LANDING_PAGES.documents;
  const at = documents.findIndex((document) => document.name === name);
  const document = documents[at];
  const before = documents.slice(0, at).reduce((total, { pages }) => total + pages, 0);
  return before + ("cited" in document ? document.cited.page - 1 : 0);
}

export function multiply(a: ArrayLike<number>, b: ArrayLike<number>): [number, number, number, number] {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** Turn around y, then x, then z. */
export function turn(x: number, y: number, z: number): [number, number, number, number] {
  const spinY = [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
  const spinX = [Math.sin(x / 2), 0, 0, Math.cos(x / 2)];
  const spinZ = [0, 0, Math.sin(z / 2), Math.cos(z / 2)];
  return multiply(multiply(spinY, spinX), spinZ);
}

export function rotate(q: ArrayLike<number>, x: number, y: number, z: number): [number, number, number] {
  const tx = 2 * (q[1] * z - q[2] * y);
  const ty = 2 * (q[2] * x - q[0] * z);
  const tz = 2 * (q[0] * y - q[1] * x);
  return [x + q[3] * tx + q[1] * tz - q[2] * ty, y + q[3] * ty + q[2] * tx - q[0] * tz, z + q[3] * tz + q[0] * ty - q[1] * tx];
}

/** Put a page at a place of a group that is itself turned and moved. */
function put(out: Float32Array, place: readonly number[], own: ArrayLike<number>, group: ArrayLike<number>, x: number, y: number) {
  const [px, py, pz] = rotate(group, place[0], place[1], place[2]);
  out[0] = px + x;
  out[1] = py + y;
  out[2] = pz;
  out.set(multiply(group, own), 3);
}

function shape(out: Float32Array, index: number, size: number, bend: number, light = 1, tint = 0) {
  const flat = LANDSCAPE.has(index);
  out[7] = flat ? size : size * 0.707;
  out[8] = flat ? size * 0.707 : size;
  out[9] = bend;
  out[10] = light;
  out[11] = tint;
  out[12] = 0;
}

/** Beside the text on a wide screen, above it on a phone. */
const centre = ({ wide, halfWidth, halfHeight }: View): [number, number] => wide ? [halfWidth * 0.46, 0] : [0, halfHeight * 0.44];

/** Hero: a funnel of paper. */
export const storm: Formation = (index, time, view, out) => {
  const [cx, cy] = centre(view);
  const height = (random(index, 2) - 0.5) * 2;
  const angle = random(index, 0) * TAU + time * (0.1 + 0.1 * random(index, 1));
  const radius = (0.55 + 0.75 * height * height + 0.9 * random(index, 3)) * (view.wide ? 1.75 : 1.25) * (1 + 0.22 * view.gust);
  out[0] = cx + Math.cos(angle) * radius;
  out[1] = cy + height * view.halfHeight * (view.wide ? 1.12 : 0.62) + Math.sin(time * 0.4 + random(index, 4) * TAU) * 0.1;
  out[2] = Math.sin(angle) * radius - 0.4;
  // Nothing found: one page after the other turns its back, from the top down.
  const wave = Math.min(1, Math.max(0, view.turned * 1.8 - (1 - height) * 0.4));
  const facing = Math.PI / 2 - angle + 0.5 * Math.sin(time * 0.3 + random(index, 5) * TAU);
  out.set(turn(
    0.5 * Math.sin(time * 0.35 + random(index, 4) * 9) * (1 - wave),
    facing + (Math.PI - facing) * wave * wave * (3 - 2 * wave),
    (random(index, 5) - 0.5) * (1.3 - wave),
  ), 3);
  shape(out, index, 0.66, 0.3 + 0.12 * Math.sin(time * 1.3 + random(index, 3) * TAU), 1 - 0.45 * wave);
};

/** Step 1: three documents, as thick as they really are. */
export const stacks: Formation = (index, _time, view, out) => {
  const [cx, cy] = centre(view);
  const { document, page, pages } = PLACE[index];
  const scale = view.wide ? 1 : 0.82;
  const x = [-1.5, 0.12, 1.35][document] * scale;
  const z = [0.2, -0.8, 0.5][document] * scale;
  const y = (-1.25 + (pages - 1 - page) * 0.0125) * scale;
  put(out, [x, y, z], turn(-Math.PI / 2, 0, (random(index, 0) - 0.5) * 0.09 + [0.12, -0.2, 0.3][document]), turn(0.5, -0.42, 0), cx, cy);
  shape(out, index, 1.5 * scale, 0);
};

/** Step 2: a round library that everybody stands in front of. */
export const ring: Formation = (index, time, view, out) => {
  const [cx, cy] = centre(view);
  const tier = index % 3;
  const angle = (Math.floor(index / 3) / (COUNT / 3)) * TAU + time * (tier === 1 ? -0.09 : 0.09);
  const scale = view.wide ? 1 : 0.7;
  const radius = 2.15 * scale;
  put(out, [Math.sin(angle) * radius, (tier - 1) * 1.02 * scale, Math.cos(angle) * radius], turn(0, angle + 0.75, 0), turn(0.3, 0, -0.1), cx, cy);
  shape(out, index, 0.92 * scale, 0.12);
};

/** Step 3: all pages side by side, and the one that holds the answer. */
export const wall: Formation = (index, time, view, out) => {
  const [cx, cy] = centre(view);
  const cell = view.wide ? (view.halfHeight * 1.86) / LANDING_PAGES.rows : (view.halfWidth * 1.9) / LANDING_PAGES.columns / 0.76;
  const column = index % LANDING_PAGES.columns - (LANDING_PAGES.columns - 1) / 2;
  const row = (LANDING_PAGES.rows - 1) / 2 - Math.floor(index / LANDING_PAGES.columns);
  const group = turn(0, -0.34 + 0.05 * Math.sin(time * 0.4), 0);
  if (index === view.cited) {
    put(out, [0, 0, 2.6], turn(0, 0.22, -0.03), group, cx, cy);
    shape(out, index, view.wide ? 2.5 : 1.9, 0.05);
    out[12] = 1;
    return;
  }
  put(out, [column * cell * 0.76, row * cell, 0], [0, 0, 0, 1], group, cx, cy);
  shape(out, index, cell * (LANDSCAPE.has(index) ? 0.69 : 0.92), 0, 0.72);
};

const PER_ORGANIZATION = Math.ceil(COUNT / 3);

/** Separate data: three columns that never touch. */
export const vaults: Formation = (index, time, view, out) => {
  const [cx, cy] = centre(view);
  const organization = Math.floor(index / PER_ORGANIZATION);
  const place = index % PER_ORGANIZATION;
  const focus = view.focus[organization];
  const scale = view.wide ? 1 : 0.62;
  const angle = place * 2.39996 + time * 0.14 * (organization === 1 ? -1 : 1);
  const found = place === 40 ? focus * (1 - view.asking) : 0; // this page comes out, unless the question is about others
  const radius = 0.5;
  const height = (place / PER_ORGANIZATION - 0.5) * view.halfHeight * (view.wide ? 1.5 : 0.72);
  put(
    out,
    [
      ((organization - 1) * 1.62 + Math.sin(angle) * radius * (1 - found)) * scale,
      height * (1 - found),
      (Math.cos(angle) * radius * (1 - found) + focus * 0.9 - 0.45 + found * 1.7) * scale,
    ],
    turn(0, (angle + 0.6) * (1 - found) + Math.PI * view.asking * focus * (1 - found), 0),
    turn(0.12, -0.16, 0),
    cx,
    cy,
  );
  shape(out, index, (0.56 + found * 0.85) * scale, 0.5 * (1 - found), 0.3 + 0.7 * focus, found > 0.02 ? TINT.yellow : 0);
};

export const TINT = { white: 0, teal: 1, mint: 2, blue: 3, yellow: 4 } as const;

/** The front sheet of the logo (DociteLogo.tsx) in cells of the shape of a page: fold, quotation mark, lines. */
const LOGO_FRONT = [
  "wwwwwwwwwb....",
  "wwwwwwwwwbb...",
  "wwwwwwwwwbbbb.",
  "wwtttwtttwwwww",
  "wwtttwtttwwwww",
  "wwwttwwttwwwww",
  "wwwtwwwtwwwwww",
  "wwwbbbbbbbbwww",
  "wwwwwwwwwwwwww",
  "wwwbbbbbbbwwww",
  "wwwwwwwwwwwwww",
  "wwwbbbbbwwwwww",
  "wwwwwwwwwwwwww",
  "wwwwwwwwwwwwww",
];
const LOGO_TINT: Record<string, number> = { w: TINT.white, t: TINT.teal, b: TINT.blue };
/** Column, row, depth and colour. The sheets behind stick out on the left. */
export const LOGO: Array<[number, number, number, number]> = [
  ...LOGO_FRONT.flatMap((line, row) => [...line].flatMap((cell, column) => (cell === "." ? [] : [[column, row, 0, LOGO_TINT[cell]] as [number, number, number, number]]))),
  ...Array.from({ length: 36 }, (_, at): [number, number, number, number] => [at % 3 - 3, Math.floor(at / 3), -0.35, TINT.teal]),
  ...Array.from({ length: 26 }, (_, at): [number, number, number, number] => [at % 2 - 5, Math.floor(at / 2) + 1, -0.7, TINT.mint]),
  ...Array.from({ length: 6 }, (_, at): [number, number, number, number] => [at % 3 - 3, Math.floor(at / 3) + 12, -0.7, TINT.mint]),
];

/** The end: the same pages are the logo. */
export const logo: Formation = (index, time, view, out) => {
  const [cx, cy] = centre(view);
  const width = view.wide ? Math.min(view.halfHeight * 0.074, view.halfWidth * 0.046) : Math.min(view.halfWidth * 0.088, view.halfHeight * 0.044);
  const height = width * 1.39;
  const [column, row, depth, tint] = LOGO[index % LOGO.length];
  const spare = index >= LOGO.length ? 0.06 : 0; // the few pages left over hide behind the others
  put(out, [(column - 4.5) * width, (6.5 - row) * height, depth - spare], [0, 0, 0, 1], turn(0.08 * Math.sin(time * 0.5), 0.36 * Math.sin(time * 0.4), 0), cx, cy);
  shape(out, index, 1, 0, 1, tint);
  out[7] = width * 0.93;
  out[8] = height * 0.93;
};

export const FORMATIONS = { storm, stacks, ring, wall, vaults, logo };
export type SceneName = keyof typeof FORMATIONS;
