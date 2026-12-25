import { FileText } from "lucide-react";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { LANDING_COPY } from "@/lib/landingCopy";
import { splitAnswer } from "@/lib/reader";

const copy = LANDING_COPY.steps;
const [{ answer, source }] = LANDING_SAMPLES;
const answerEnd = String(splitAnswer(answer)[0]).trim().split(" ").slice(-8).join(" ");

/** What the pages behind each step do, and one small real piece of the product. */
const STEPS = [
  {
    scene: "stacks",
    piece: (
      <>
        <FileText size={18} aria-hidden="true" />
        <span className="lp-file">{source?.filename}</span>
        <span className="docite-status docite-status--ready">Sẵn sàng</span>
      </>
    ),
  },
  {
    scene: "ring",
    piece: (
      <>
        <span className="docite-invite-code" aria-hidden="true">••••••••••••</span>
        <span>Hết hạn sau 7 ngày</span>
      </>
    ),
  },
  { scene: "wall", piece: <span>…{answerEnd} <span className="docite-citation-number">1</span></span> },
];

export function StepsSection() {
  return (
    <section id="cach-hoat-dong" className="lp-steps">
      <div className="lp-wrap"><h2>{copy.heading}</h2></div>
      <ol>
        {copy.items.map((step, index) => (
          <li key={step.title} className="lp-scene" data-scene={STEPS[index].scene}>
            <div className="lp-wrap">
              <div className="lp-scene__text">
                <h3>{step.title}</h3>
                <p className="lp-lead">{step.text}</p>
                <div className="lp-piece">{STEPS[index].piece}</div>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
