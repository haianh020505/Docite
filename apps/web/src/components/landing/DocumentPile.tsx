import { useEffect, useLayoutEffect, useRef } from "react";
import { SourcePage } from "@/components/landing/SourcePage";
import type { LandingSample } from "@/lib/types";

const PHONE = "(max-width: 640px)";
const STILL = "(prefers-reduced-motion: reduce)";
const EASE_OUT = "cubic-bezier(.16, 1, .3, 1)";
const EASE_IN_OUT = "cubic-bezier(.5, 0, .4, 1)";

/** Where the open page rests: the transform of .lp-page in landing.css. */
const POSE = "translate3d(92px, -136px, 470px) rotateX(2deg) rotateY(-11deg) rotateZ(1.4deg) translate3d(0px, 0px, 0px) scale(.8)";
/** x, y, height and turn of a sheet inside each book: the books of landing.css, half a book up. */
const SHEETS = { law: [40, 120, 106, -38], report: [26, 126, 64, -29] } as const;

function inside(book: keyof typeof SHEETS, slide: number): string {
  const [x, y, z, turn] = SHEETS[book];
  return `translate3d(${x}px, ${y}px, 0px) rotateX(58deg) rotateY(0deg) rotateZ(${turn}deg) translate3d(0px, ${slide}px, ${z}px) scale(.66)`;
}

function fly(page: HTMLElement, book: keyof typeof SHEETS): Animation {
  if (matchMedia(PHONE).matches) { // the page comes up from the pile below it
    return page.animate([{ transform: "translateY(46%) rotate(-9deg) scale(.6)" }, { transform: "rotate(-.6deg)" }], { duration: 900, easing: EASE_OUT, fill: "backwards" });
  }
  return page.animate([
    { transform: inside(book, 0), easing: EASE_IN_OUT },
    { transform: inside(book, 330), offset: 0.36, easing: EASE_OUT },
    { transform: POSE },
  ], { duration: 1500, fill: "backwards" });
}

/** Every document opens a little and nothing comes out. */
function search(sheet: HTMLElement, book: keyof typeof SHEETS, delay: number): Animation {
  return sheet.animate([
    { opacity: 1, transform: inside(book, 0) },
    { opacity: 1, transform: inside(book, 96), offset: 0.45 },
    { opacity: 1, transform: inside(book, 0) },
  ], { duration: 900, delay, easing: "cubic-bezier(.4, 0, .2, 1)" });
}

function Book({ name, title, detail }: { name: string; title: string; detail: string }) {
  return (
    <div className={`lp-book lp-book--${name}`} aria-hidden="true">
      <div className="lp-book__cover"><b>{title}</b><small>{detail}</small></div>
      <i className="lp-book__front" /><i className="lp-book__right" /><i className="lp-book__left" />
    </div>
  );
}

/** replay counts the presses on the source number of the open answer: 0 when a question was just opened. */
export function DocumentPile({ sample, replay }: { sample: LandingSample; replay: number }) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const lawSheetRef = useRef<HTMLDivElement>(null);
  const reportSheetRef = useRef<HTMLDivElement>(null);
  const { source } = sample;

  // Layout effect: the page must not be painted at rest before it takes off.
  useLayoutEffect(() => {
    const page = pageRef.current;
    if (replay) page?.scrollIntoView({ block: "nearest" });
    if (matchMedia(STILL).matches) return;
    const flights = page && source
      ? [fly(page, source.book)]
      : [search(lawSheetRef.current!, "law", 0), search(reportSheetRef.current!, "report", 220)];
    return () => flights.forEach((flight) => flight.cancel());
  }, [source, replay]);

  useEffect(() => {
    const hero = sceneRef.current!.closest("section")!;
    function tilt(event: PointerEvent) {
      if (event.pointerType !== "mouse" || matchMedia(STILL).matches || matchMedia(PHONE).matches) return;
      worldRef.current!.style.setProperty("--lp-ry", `${(event.clientX / innerWidth - 0.5) * 5}deg`);
      worldRef.current!.style.setProperty("--lp-rx", `${(0.5 - event.clientY / innerHeight) * 4}deg`);
    }
    hero.addEventListener("pointermove", tilt);
    return () => hero.removeEventListener("pointermove", tilt);
  }, []);

  return (
    <div ref={sceneRef} className={`lp-scene ${source ? "" : "is-empty"}`}>
      <div ref={worldRef} className="lp-world">
        <div className="lp-floor" aria-hidden="true" />
        <Book name="procedure" title="Quy trình giải quyết thủ tục hành chính" detail="Bộ Nội vụ" />
        <Book name="report" title="Chỉ tiêu kinh tế, xã hội 2025" detail="Báo cáo của Ủy ban nhân dân tỉnh" />
        <Book name="law" title="Luật Doanh nghiệp" detail="Luật số 59/2020/QH14" />
        <div ref={reportSheetRef} className="lp-sheet" aria-hidden="true" />
        <div ref={lawSheetRef} className="lp-sheet" aria-hidden="true" />
        {source && <div key={`${source.filename}-${replay}`} ref={pageRef} className="lp-page"><SourcePage source={source} /></div>}
      </div>
    </div>
  );
}
