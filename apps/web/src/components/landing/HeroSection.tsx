import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { citedPage, type SharedWord } from "@/components/landing/citedPage";
import { SourcePage } from "@/components/landing/SourcePage";
import { FLIGHT_SECONDS, pageIndex } from "@/components/landing/stage/formations";
import type { Stage } from "@/components/landing/stage/stage";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { AUTH_LINKS, LANDING_COPY } from "@/lib/landingCopy";
import { NO_SOURCE_HINT, splitAnswer } from "@/lib/reader";
import type { LandingSample } from "@/lib/types";

const copy = LANDING_COPY.hero;
/** Between words, but not inside a number: "6 650" is one word. The same as in render_landing_pages.py. */
const BETWEEN_WORDS = /(?<=\D)\s+|\s+(?=\D)/;

/** Milliseconds after a question is pressed. */
const LATEST = 3000;

interface AnswerProps {
  sample: LandingSample;
  onSource: () => void;
  onRun: (run: number | null) => void;
}

/** Words that stand in the source keep the face of the print; the words the AI added do not. */
function Answer({ sample, onSource, onRun }: AnswerProps) {
  const { source } = sample;
  if (!source) return sample.answer;
  const { words } = citedPage(source.book);
  let at = 0;
  return splitAnswer(sample.answer).map((part, index) => {
    if (typeof part === "number") {
      return <button key={index} type="button" className="lp-number" aria-label={`Nguồn ${part}: ${source.filename}, trang ${source.page}`} onClick={onSource}>{part}</button>;
    }
    return part.split(BETWEEN_WORDS).filter(Boolean).map((word) => {
      const shared = words[at++];
      return (
        <Fragment key={at}>
          {/^[.,]/.test(word) ? "" : " "}
          {shared
            ? <span className="lp-word" data-word={at - 1} onPointerEnter={() => onRun(shared[0])} onPointerLeave={() => onRun(null)}>{word}</span>
            : <span className="lp-word--ai">{word}</span>}
        </Fragment>
      );
    });
  });
}

/** Lift every shared word from its place on the page and carry it to its place in the answer. */
function tell(answer: HTMLElement, paper: HTMLElement, words: ReadonlyArray<SharedWord | null>): Animation[] {
  const page = paper.querySelector(".lp-print-page")!.getBoundingClientRect();
  const marks = paper.querySelectorAll(".lp-print-page__mark");
  // Read every place before anything moves.
  const flights = [...answer.querySelectorAll<HTMLElement>(".lp-word")].map((element) => ({ element, box: element.getBoundingClientRect(), from: words[Number(element.dataset.word)]! }));
  const step = Math.min(70, 1300 / flights.length);
  return flights.flatMap(({ element, box, from: [, x, y, width, height] }, order) => {
    const dx = page.left + (x + width / 2) * page.width - box.left - box.width / 2;
    const dy = page.top + (y + height / 2) * page.height - box.top - box.height / 2;
    const size = (height * page.height) / box.height;
    const delay = 450 + order * step;
    const ink = { color: "#14204a", backgroundColor: "#ffe27a" };
    return [
      marks[order].animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 260, delay: delay - 200, easing: "ease-out", fill: "backwards" }),
      element.animate([
        { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(${size})`, ...ink },
        { opacity: 1, transform: `translate(${dx}px, ${dy}px) scale(${size})`, ...ink, offset: 0.1 },
        { opacity: 1, transform: `translate(${dx * 0.93}px, ${dy - 34}px) scale(${size * 1.35})`, ...ink, offset: 0.3, easing: "cubic-bezier(.5, 0, .15, 1)" },
        { opacity: 1, transform: "none", ...ink }, // then at once white print: no half tones that nobody can read
      ], { duration: 1200, delay, fill: "backwards" }),
    ];
  });
}

/** stage: undefined while it loads, null when the pages cannot be drawn. */
export function HeroSection({ stage }: { stage: Stage | null | undefined }) {
  const [{ open, replay }, setView] = useState({ open: 0, replay: 0 });
  const [landed, setLanded] = useState("");
  const [activeRun, setActiveRun] = useState<number | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const answersRef = useRef<HTMLUListElement>(null);
  const { source } = LANDING_SAMPLES[open];
  const flight = `${open}-${replay}`;
  const isLanded = landed === flight;

  // Told when the page has landed and the answer or the page is on screen: on a phone both start below the first screen.
  const watchRef = useRef<IntersectionObserver>(undefined);
  const land = useCallback(() => {
    watchRef.current?.disconnect();
    watchRef.current = new IntersectionObserver((entries, watch) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      setLanded(flight);
    }, { threshold: 0.2 });
    for (const seen of [answersRef.current?.querySelector(".lp-answer:not([inert])"), paperRef.current?.querySelector(".lp-print-page")]) {
      if (seen) watchRef.current.observe(seen);
    }
  }, [flight]);

  // A slow connection or machine must not hide the source, however late the stage comes.
  const startRef = useRef(0);
  useEffect(() => {
    startRef.current = performance.now();
    const late = setTimeout(land, LATEST);
    return () => {
      clearTimeout(late);
      watchRef.current?.disconnect();
    };
  }, [land]);

  useEffect(() => {
    if (stage === null) { // once the answer has opened
      const opened = setTimeout(land, 650);
      return () => clearTimeout(opened);
    }
    const paper = paperRef.current?.querySelector<HTMLElement>(".lp-print-page"); // without the quotation under it
    if (paper && source) stage?.fly(pageIndex(source.book), paper, land, performance.now() - startRef.current > LATEST - FLIGHT_SECONDS * 1000);
    else stage?.findNothing();
  }, [stage, source, land]);

  useEffect(() => {
    if (replay) paperRef.current?.querySelector(".lp-print-page")?.scrollIntoView({ block: "nearest" });
  }, [replay]);

  // Layout effect: the words must not be seen in the answer before they leave the page.
  useLayoutEffect(() => {
    const answer = answersRef.current?.querySelector<HTMLElement>(".lp-answer:not([inert])");
    if (!isLanded || !source || !answer || !paperRef.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations = tell(answer, paperRef.current, citedPage(source.book).words);
    return () => animations.forEach((animation) => animation.cancel());
  }, [isLanded, source, flight]);

  return (
    <section className="lp-hero" data-scene="storm">
      <div className="lp-hero__copy">
        <h1>
          {copy.title[0]}
          <span className="lp-swipe"><span>{copy.title[1]}</span><span aria-hidden="true">{copy.title[1]}</span></span>
          {copy.title[2]}
        </h1>
        <p className="lp-lead">{copy.lead}</p>
        <div className="lp-actions">
          <Link to={AUTH_LINKS.register.href} className="lp-btn lp-btn--solid">{AUTH_LINKS.register.label}</Link>
          <Link to={AUTH_LINKS.invite.href} className="lp-btn lp-btn--line">{AUTH_LINKS.invite.label}</Link>
        </div>
        <ul ref={answersRef} className={`lp-questions ${isLanded || !source ? "is-told" : ""}`}>
          {LANDING_SAMPLES.map((sample, index) => (
            <li key={sample.question}>
              <button type="button" className="lp-question" aria-expanded={index === open} aria-controls={`lp-answer-${index}`} onClick={() => { setActiveRun(null); setLanded(""); setView({ open: index, replay: 0 }); }}>
                <span>{sample.question}</span>
                <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <div id={`lp-answer-${index}`} className="lp-answer" inert={index !== open}>
                <div>
                  <p className="lp-answer__text"><Answer sample={sample} onRun={setActiveRun} onSource={() => setView((view) => ({ ...view, replay: view.replay + 1 }))} /></p>
                  <p className="lp-answer__source">{sample.source ? `${copy.legend} ${sample.source.filename}, trang ${sample.source.page} của tệp.` : NO_SOURCE_HINT}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <p className="lp-origin">{copy.origin}{stage && ` ${copy.originPages}`}</p>
      </div>
      <div className="lp-hero__paper">
        {source && (
          <div key={flight} ref={paperRef} className={`lp-page lp-page--${source.book} ${isLanded ? "is-landed" : ""}`}>
            <SourcePage source={source} activeRun={activeRun} />
          </div>
        )}
      </div>
    </section>
  );
}
