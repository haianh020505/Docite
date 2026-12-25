import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { SourcePage } from "@/components/landing/SourcePage";
import { pageIndex } from "@/components/landing/stage/formations";
import type { Stage } from "@/components/landing/stage/stage";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { AUTH_LINKS, LANDING_COPY } from "@/lib/landingCopy";
import { NO_SOURCE_HINT, splitAnswer } from "@/lib/reader";
import type { LandingSample } from "@/lib/types";

const copy = LANDING_COPY.hero;
const LAST_WORD = /\S+\s*$/;
const PUNCTUATION = /^[.,;:!?]+/;

/** A source number stays on one line with the word before it and the punctuation after it. */
function Answer({ sample, onSource }: { sample: LandingSample; onSource: () => void }) {
  const parts = splitAnswer(sample.answer);
  return parts.map((part, index) => {
    const before = parts[index - 1];
    const after = parts[index + 1];
    if (typeof part === "string") {
      const start = typeof before === "number" ? part.replace(PUNCTUATION, "") : part;
      return typeof after === "number" ? start.replace(LAST_WORD, "") : start;
    }
    return (
      <span key={index} className="lp-keep">
        {typeof before === "string" && before.match(LAST_WORD)?.[0].trim()}
        <button type="button" className="lp-number" aria-label={`Nguồn ${part}: ${sample.source?.filename}, trang ${sample.source?.page}`} onClick={onSource}>{part}</button>
        {typeof after === "string" && after.match(PUNCTUATION)?.[0]}
      </span>
    );
  });
}

/** stage: undefined while it loads, null when the pages cannot be drawn. */
export function HeroSection({ stage }: { stage: Stage | null | undefined }) {
  const [{ open, replay }, setView] = useState({ open: 0, replay: 0 });
  const [landed, setLanded] = useState("");
  const paperRef = useRef<HTMLDivElement>(null);
  const { source } = LANDING_SAMPLES[open];
  const flight = `${open}-${replay}`;

  useEffect(() => {
    const paper = paperRef.current;
    if (replay) paper?.scrollIntoView({ block: "nearest" });
    if (paper && source) stage?.fly(pageIndex(source.book), paper, () => setLanded(flight));
    else stage?.findNothing();
    const late = setTimeout(() => setLanded(flight), 3000); // a slow connection or machine must not hide the source
    return () => clearTimeout(late);
  }, [stage, source, replay, flight]);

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
        <ul className="lp-questions">
          {LANDING_SAMPLES.map((sample, index) => (
            <li key={sample.question}>
              <button type="button" className="lp-question" aria-expanded={index === open} aria-controls={`lp-answer-${index}`} onClick={() => setView({ open: index, replay: 0 })}>
                <span>{sample.question}</span>
                <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <div id={`lp-answer-${index}`} className="lp-answer" inert={index !== open}>
                <div>
                  <p><Answer sample={sample} onSource={() => setView((view) => ({ ...view, replay: view.replay + 1 }))} /></p>
                  <p className="lp-answer__source">{sample.source ? `${sample.source.filename}, trang ${sample.source.page}` : NO_SOURCE_HINT}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <p className="lp-origin">{copy.origin}</p>
      </div>
      <div className="lp-hero__paper">
        {source && (
          <div key={flight} ref={paperRef} className={`lp-page ${stage === null || landed === flight ? "is-landed" : ""}`}>
            <SourcePage source={source} />
          </div>
        )}
      </div>
    </section>
  );
}
