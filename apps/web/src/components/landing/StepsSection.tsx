import { FileText } from "lucide-react";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { LANDING_COPY } from "@/lib/landingCopy";
import { splitAnswer } from "@/lib/reader";

const copy = LANDING_COPY.steps;
const [{ answer, source }] = LANDING_SAMPLES;
const answerEnd = String(splitAnswer(answer)[0]).trim().split(" ").slice(-8).join(" ");

/** One small real piece of the product per step. */
const PIECES = [
  <>
    <FileText size={18} aria-hidden="true" />
    <span className="lp-file">{source?.filename}</span>
    <span className="docite-status docite-status--ready">Sẵn sàng</span>
  </>,
  <>
    <span className="docite-invite-code" aria-hidden="true">••••••••••••</span>
    <span>Hết hạn sau 7 ngày</span>
  </>,
  <span>…{answerEnd} <span className="docite-citation-number">1</span></span>,
];

export function StepsSection() {
  return (
    <section id="cach-hoat-dong" className="lp-section">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <ol className="lp-steps">
          {copy.items.map((step, index) => (
            <li key={step.title}>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
              <div className="lp-piece">{PIECES[index]}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
