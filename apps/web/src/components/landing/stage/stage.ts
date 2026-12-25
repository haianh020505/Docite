import lawUrl from "@/assets/landing/cited-law.webp";
import reportUrl from "@/assets/landing/cited-report.webp";
import lawSmallUrl from "@/assets/landing/cited-law-small.webp";
import reportSmallUrl from "@/assets/landing/cited-report-small.webp";
import pagesUrl from "@/assets/landing/pages.webp";
import pagesSmallUrl from "@/assets/landing/pages-small.webp";
import { COUNT, FLIGHT_SECONDS, FLOATS, FORMATIONS, multiply, random, rotate, turn, type SceneName, type View } from "@/components/landing/stage/formations";
import { LANDING_PAGES } from "@/content/landingPages";

/** Draws the 282 pages behind the landing page. WebGL2 without a library: one quad, drawn 282 times. */

const FIELD = [18, 36, 108].map((value) => value / 255); // --lp-field in landing.css
/** The breakpoint of landing.css: one column. */
const NARROW = "(max-width: 1100px)";
const LENS = 1 / Math.tan((32 * Math.PI) / 360);
const CITED = LANDING_PAGES.documents.flatMap((document) => ("cited" in document ? [document.cited] : []));

const VERTEX = `#version 300 es
layout(location=0) in vec2 aGrid;
layout(location=1) in vec3 aPlace;
layout(location=2) in vec4 aTurn;
layout(location=3) in vec4 aShape; // width, height, bend, light
layout(location=4) in vec2 aInk;   // tint, mark
layout(location=5) in vec2 aCell;  // cell in the big image, which cited page or -1
uniform vec4 uView;
uniform vec3 uLens;
out vec2 vUv; out vec3 vNormal; out float vDepth;
flat out vec2 vCell; flat out vec3 vInk;
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  float bend = aShape.z;
  vec3 local = vec3(aGrid * aShape.xy, bend * aShape.x * (1.6 * aGrid.x * aGrid.x + 0.8 * aGrid.x * aGrid.y));
  vec3 normal = normalize(vec3(-bend * (3.2 * aGrid.x + 0.8 * aGrid.y), -bend * 0.8 * aGrid.x, 1.0));
  vec3 seen = turned(uView, turned(aTurn, local) + aPlace);
  seen.z -= uLens.z;
  vNormal = turned(uView, turned(aTurn, normal));
  vUv = vec2(aGrid.x + 0.5, 0.5 - aGrid.y);
  vDepth = -seen.z; vCell = aCell; vInk = vec3(aInk, aShape.w);
  gl_Position = vec4(seen.xy * uLens.xy, -1.004 * seen.z - 0.2004, -seen.z);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vNormal; in float vDepth;
flat in vec2 vCell; flat in vec3 vInk;
uniform sampler2D uPages; uniform sampler2D uLaw; uniform sampler2D uReport; uniform bool uReportReady;
uniform vec2 uGrid; uniform vec3 uField; uniform vec4 uMarks[2]; uniform vec2 uFog;
out vec4 color;
const vec3 PAPER = vec3(0.99, 0.985, 0.965);
const vec3 TINTS[5] = vec3[5](vec3(1.0), vec3(0.16, 0.74, 0.69), vec3(0.62, 0.86, 0.85), vec3(0.45, 0.68, 0.98), vec3(1.0, 0.886, 0.478));
void main() {
  vec2 cell = vec2(mod(vCell.x, uGrid.x), floor(vCell.x / uGrid.x));
  float small = texture(uPages, (cell + clamp(vUv, 0.004, 0.996)) / uGrid).r;
  int slot = int(vCell.y);
  vec3 law = texture(uLaw, vUv).rgb;
  vec3 report = texture(uReport, vUv).rgb;
  vec3 paper = slot == 0 ? law : slot == 1 && uReportReady ? report : mix(vec3(0.09, 0.12, 0.27), PAPER, small);
  if (vInk.y > 0.0 && slot >= 0) {
    vec4 mark = uMarks[slot];
    float reach = mix(mark.x, mark.z, vInk.y);
    if (vUv.x > mark.x && vUv.x < reach && vUv.y > mark.y && vUv.y < mark.w) paper *= TINTS[4];
  }
  if (!gl_FrontFacing) paper = PAPER * 0.94;
  paper *= TINTS[int(vInk.x + 0.5)];
  vec3 normal = normalize(gl_FrontFacing ? vNormal : -vNormal);
  float light = 0.42 + 0.67 * max(dot(normal, normalize(vec3(-0.32, 0.42, 0.85))), 0.0);
  float fog = smoothstep(uFog.x, uFog.y, vDepth) * 0.82;
  // Above 1 the page loses light and fog: it lands as the very picture that the hero shows.
  vec3 seen = mix(mix(paper * light, uField, fog), paper, clamp(vInk.z - 1.0, 0.0, 1.0));
  color = vec4(mix(uField, seen, min(vInk.z, 1.0)), 1.0);
}`;

interface Flight {
  index: number;
  element: HTMLElement;
  progress: number;
  returning: boolean;
  onLand: () => void;
}

export interface Stage {
  /** Reduced motion: there is nothing to pause. */
  readonly still: boolean;
  /** Send a page to where element is on screen; the page that is out returns. at once: no time left to fly. */
  fly(index: number, element: HTMLElement, onLand: () => void, atOnce: boolean): void;
  /** Nothing found: the page that is out returns and all pages show their backs. */
  findNothing(): void;
  /** The organization in front, and whether it asks about another one. */
  setOrganization(index: number, asking: boolean): void;
  setPaused(paused: boolean): void;
  destroy(): void;
}

/** How strongly the pointer blows the pages away: a storm gives way, a wall hardly does. */
const WIND: Record<SceneName, number> = { storm: 1, stacks: 0.3, ring: 0.4, wall: 0.25, vaults: 0.3, logo: 0.25 };

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);

async function program(gl: WebGL2RenderingContext): Promise<WebGLProgram> {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  // Asking for the result too early would stop the page until the shaders are ready.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  while (parallel && !gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR)) await new Promise((resolve) => setTimeout(resolve, 20));
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error("landing stage: the shaders do not link");
  return made;
}

async function texture(gl: WebGL2RenderingContext, unit: number, url: string) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap); // grey, but only RGBA is copied without converting
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  bitmap.close();
}

/** The two triangles of a page, cut into strips so that it can bend. */
function sheet(gl: WebGL2RenderingContext): number {
  const [across, down] = [8, 4];
  const points: number[] = [];
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
    const [left, right, top, bottom] = [x / across - 0.5, (x + 1) / across - 0.5, 0.5 - y / down, 0.5 - (y + 1) / down];
    points.push(left, top, left, bottom, right, bottom, left, top, right, bottom, right, top);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return points.length / 2;
}

/**
 * scenes: the sections that show the pages, in the order of the page, each with its data-scene.
 * still: reduced motion. The pages take their places without travelling and nothing flies.
 * Resolves to null when the browser cannot draw it: the page must work without.
 */
export async function createStage(canvas: HTMLCanvasElement, scenes: HTMLElement[], still: boolean): Promise<Stage | null> {
  // Without a graphics card every frame would block the page: better no pages than a page that stutters.
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const small = matchMedia(NARROW).matches;
  const [shaders] = await Promise.all([program(gl), texture(gl, 0, small ? pagesSmallUrl : pagesUrl), texture(gl, 1, small ? lawSmallUrl : lawUrl)]);
  gl.useProgram(shaders);

  const vertices = sheet(gl);
  const pages = new Float32Array(COUNT * FLOATS);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, pages.byteLength, gl.DYNAMIC_DRAW);
  [[1, 3, 0], [2, 4, 3], [3, 4, 7], [4, 2, 11]].forEach(([location, size, offset]) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    gl.vertexAttribDivisor(location, 1);
  });
  const citedPages: number[] = [];
  let before = 0;
  for (const document of LANDING_PAGES.documents) {
    if ("cited" in document) citedPages.push(before + document.cited.page - 1);
    before += document.pages;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: COUNT }, (_, index) => [index, citedPages.indexOf(index)]).flat()), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(5, 1);

  const uniform = (name: string) => gl.getUniformLocation(shaders, name);
  const uView = uniform("uView");
  const uLens = uniform("uLens");
  const uFog = uniform("uFog");
  gl.uniform1i(uniform("uPages"), 0);
  gl.uniform1i(uniform("uLaw"), 1);
  gl.uniform1i(uniform("uReport"), 2);
  gl.uniform2f(uniform("uGrid"), LANDING_PAGES.columns, LANDING_PAGES.rows);
  gl.uniform3fv(uniform("uField"), FIELD);
  gl.uniform4fv(uniform("uMarks"), CITED.flatMap(({ place }) => place));
  gl.clearColor(FIELD[0], FIELD[1], FIELD[2], 1);
  gl.enable(gl.DEPTH_TEST);

  const names = scenes.map((scene) => scene.dataset.scene as SceneName);
  const view: View = { halfWidth: 1, halfHeight: 1, wide: true, cited: citedPages[0], focus: [1, 0, 0], asking: 0, turned: 0, gust: 1 };
  const goal = { focus: 0, asking: 0, turned: 0 };
  const pointer = { x: 0, y: 0, goalX: 0, goalY: 0, near: 0, goalNear: 0 };
  const here = new Float32Array(FLOATS);
  const next = new Float32Array(FLOATS);
  let flights: Flight[] = [];
  let distance = 11;
  let position = 0; // 1.5: halfway from the second to the third scene
  let time = 0;
  let calm = 1;
  let last = 0;
  let frame = 0;
  let paused = still;
  let density = Math.min(devicePixelRatio, 1.75);
  let slow = 0;
  let effort = 0; // 1: fewer pixels, 2: no drifting
  let destroyed = false;

  function resize() {
    canvas.width = Math.round(canvas.clientWidth * density);
    canvas.height = Math.round(canvas.clientHeight * density);
    const aspect = canvas.clientWidth / canvas.clientHeight;
    view.wide = !matchMedia(NARROW).matches;
    distance = view.wide ? 11 : Math.max(11, 7.6 / aspect);
    view.halfHeight = distance / LENS;
    view.halfWidth = view.halfHeight * aspect;
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.uniform3f(uLens, LENS / aspect, LENS, distance);
    gl!.uniform2f(uFog, distance - 1, distance + 5.5);
    // At once: a resized canvas is empty until it is drawn.
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  /** Where the scroll position is between the scenes; the change happens while the next scene comes in. */
  function scenePosition(): number {
    const height = innerHeight;
    const centres = scenes.map((scene) => { const box = scene.getBoundingClientRect(); return box.top + box.height / 2 - height / 2; });
    let current = 0;
    while (current < centres.length - 1 && centres[current + 1] <= 0) current++;
    if (current === centres.length - 1) return current;
    const span = Math.min(height, centres[current + 1] - centres[current]) * 0.9;
    return current + smooth(1 - centres[current + 1] / span);
  }

  const showing = () => scenes.some((scene) => { const box = scene.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; });

  /** Mix here into next, page by page, over a small detour. */
  function blend(index: number, amount: number) {
    const t = smooth(amount * 1.7 - random(index, 1) * 0.7);
    const detour = Math.sin(Math.PI * t);
    const [a, b, c] = [random(index, 2) - 0.5, random(index, 3) - 0.5, random(index, 4)];
    const sign = here[3] * next[3] + here[4] * next[4] + here[5] * next[5] + here[6] * next[6] < 0 ? -1 : 1;
    for (let at = 0; at < FLOATS; at++) here[at] += (next[at] * (at > 2 && at < 7 ? sign : 1) - here[at]) * t;
    here[11] = t > 0.5 ? next[11] : here[11] > 0 && t > 0 ? 0 : here[11];
    here[0] += a * detour * 2.2;
    here[1] += b * detour * 2.2;
    here[2] += c * detour * 1.8;
    const length = Math.hypot(here[3], here[4], here[5], here[6]);
    for (let at = 3; at < 7; at++) here[at] /= length;
    if (detour > 0.001) here.set(multiply(here.subarray(3, 7), turn(a * detour * 5, b * detour * 5, 0)), 3);
  }

  /** The page on its way to, or lying at, the place of an element of the page. */
  function land(flight: Flight, tilt: ArrayLike<number>) {
    const { element } = flight;
    const box = element.getBoundingClientRect();
    const depth = 5.2;
    const unit = (2 * depth) / LENS / canvas.clientHeight;
    const x = (box.left + box.width / 2 - canvas.clientWidth / 2) * unit;
    const y = (canvas.clientHeight / 2 - box.top - box.height / 2) * unit;
    const back = [-tilt[0], -tilt[1], -tilt[2], tilt[3]];
    const t = easeInOut(flight.progress);
    next.set(rotate(back, x, y, distance - depth));
    next.set(back, 3);
    const [width, height] = [element.offsetWidth * unit, element.offsetHeight * unit];
    const sign = here[3] * next[3] + here[4] * next[4] + here[5] * next[5] + here[6] * next[6] < 0 ? -1 : 1;
    for (let at = 0; at < 7; at++) here[at] += (next[at] * (at > 2 ? sign : 1) - here[at]) * t;
    const length = Math.hypot(here[3], here[4], here[5], here[6]);
    for (let at = 3; at < 7; at++) here[at] /= length;
    here[2] += Math.sin(Math.PI * t) * 0.8;
    here[7] += (width - here[7]) * t;
    here[8] += (height - here[8]) * t;
    here[9] *= 1 - t;
    here[10] = 1 + t;
  }

  function draw(now: number) {
    frame = 0;
    if (destroyed) return;
    const passed = (now - last) / 1000 || 0.016;
    const seconds = Math.min(0.05, passed);
    last = now;
    const target = scenePosition();
    const toward = (value: number, end: number, speed: number) => still ? end : value + (end - value) * (1 - Math.exp(-seconds * speed));
    position = still ? Math.round(target) : toward(position, target, 7);
    // The storm holds its breath while a page is being read.
    calm = toward(calm, flights.some((flight) => !flight.returning) ? 0.25 : 1, 1.5);
    if (!paused) time += seconds * (calm + view.gust * 9);
    view.gust = toward(view.gust, 0, 1.5);
    view.turned = toward(view.turned, goal.turned, 2.6);
    view.asking = toward(view.asking, goal.asking, 4);
    view.focus = view.focus.map((value, index) => toward(value, index === goal.focus ? 1 : 0, 5));
    pointer.x = toward(pointer.x, pointer.goalX, 5);
    pointer.y = toward(pointer.y, pointer.goalY, 5);
    pointer.near = toward(pointer.near, pointer.goalNear, 4);

    for (const flight of flights) {
      const step = Math.min(0.25, passed) / FLIGHT_SECONDS; // on time also when frames are missing
      flight.progress = flight.returning ? flight.progress - step * 1.3 : Math.min(1, flight.progress + step);
      if (flight.progress === 1 && !flight.returning) flight.onLand();
    }
    flights = flights.filter((flight) => flight.progress > 0 || !flight.returning);

    const tilt = turn(-pointer.y * 0.05, pointer.x * 0.07, 0);
    const from = Math.min(names.length - 1, Math.floor(position));
    const share = position - from;
    const wind = pointer.near * (WIND[names[from]] * (1 - share) + (share ? WIND[names[from + 1]] * share : 0));
    const [windX, windY] = [pointer.x * view.halfWidth, pointer.y * view.halfHeight];
    for (let index = 0; index < COUNT; index++) {
      FORMATIONS[names[from]](index, time, view, here);
      if (share > 0.0005) {
        FORMATIONS[names[from + 1]](index, time, view, next);
        blend(index, share);
      }
      if (wind > 0.005 && here[12] === 0) {
        const [dx, dy] = [here[0] - windX, here[1] - windY];
        const far = Math.hypot(dx, dy);
        const push = Math.max(0, 1 - far / 1.5) ** 2 * wind;
        if (push > 0) {
          here[0] += (dx / (far + 0.01)) * push * 0.9;
          here[1] += (dy / (far + 0.01)) * push * 0.9;
          here[2] += push * 0.7;
        }
      }
      const flight = flights.find((one) => one.index === index);
      if (flight) {
        // Scrolling on takes the page back into the crowd, from nothing: its paper stays in the hero.
        if (position < 0.02) land(flight, tilt);
        else if (position < 0.35) { const size = smooth(position / 0.35); here[7] *= size; here[8] *= size; }
      }
      pages.set(here, index * FLOATS);
    }

    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.uniform4f(uView, tilt[0], tilt[1], tilt[2], tilt[3]);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, pages);
    gl!.drawArraysInstanced(gl!.TRIANGLES, 0, vertices, COUNT);

    // A machine that cannot keep up gets fewer pixels, and then no drifting, only what the visitor starts.
    if (effort < 2) {
      slow = passed > 0.026 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40) {
        slow = 0;
        effort = density > 1 ? 1 : 2;
        density = 1;
        if (effort === 2) paused = true;
        resize();
      }
    }

    const settled = Math.abs(position - target) < 0.001 && !flights.some((flight) => flight.returning || flight.progress < 1)
      && Math.abs(view.turned - goal.turned) < 0.002 && Math.abs(view.asking - goal.asking) < 0.002 && view.focus[goal.focus] > 0.998
      && Math.abs(pointer.x - pointer.goalX) + Math.abs(pointer.y - pointer.goalY) + Math.abs(pointer.near - pointer.goalNear) < 0.004;
    if (!document.hidden && showing() && !(paused && settled)) wake();
  }

  // The second cited page is only needed once its question is pressed; until then it flies in the small size.
  let report: Promise<void> | undefined;
  function loadReport() {
    report ??= texture(gl!, 2, small ? reportSmallUrl : reportUrl).then(() => {
      if (!destroyed) gl!.uniform1i(uniform("uReportReady"), 1);
    }, () => {}); // the small picture stays
  }

  function wake() {
    if (!frame && !destroyed) frame = requestAnimationFrame(draw);
  }
  function stop() {
    destroyed = true;
    cancelAnimationFrame(frame);
    canvas.classList.remove("is-ready");
  }
  function onPointer(event: PointerEvent) {
    if (event.pointerType !== "mouse" || still || paused) return;
    pointer.goalX = (event.clientX / innerWidth) * 2 - 1;
    pointer.goalY = 1 - (event.clientY / innerHeight) * 2;
    pointer.goalNear = 1;
    wake();
  }
  function onLeave() {
    pointer.goalNear = 0;
    wake();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", stop); // the page goes on without the pages
  addEventListener("scroll", wake, { passive: true });
  addEventListener("pointermove", onPointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", wake);
  position = scenePosition();
  resize();

  return {
    still,
    fly(index, element, onLand, atOnce) {
      if (index === citedPages[1]) loadReport();
      goal.turned = 0;
      if (still || atOnce || position > 0.5) {
        flights = [{ index, element, progress: 1, returning: false, onLand: () => {} }];
        onLand();
      } else {
        flights = flights.filter((flight) => flight.index !== index).map((flight) => ({ ...flight, returning: true }));
        flights.push({ index, element, progress: 0.001, returning: false, onLand: once(onLand) });
        view.gust = 1;
      }
      wake();
    },
    findNothing() {
      flights = flights.map((flight) => ({ ...flight, returning: true }));
      goal.turned = 1;
      if (!still) view.gust = 0.6;
      wake();
    },
    setOrganization(index, asking) {
      goal.focus = index;
      goal.asking = asking ? 1 : 0;
      wake();
    },
    setPaused(value) {
      paused = value || still;
      wake();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      removeEventListener("scroll", wake);
      removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", wake);
      gl.getExtension("WEBGL_lose_context")?.loseContext(); // about 48 MB of pictures
    },
  };
}

function once(run: () => void): () => void {
  let done = false;
  return () => {
    if (!done) run();
    done = true;
  };
}
