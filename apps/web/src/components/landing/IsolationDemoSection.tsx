import { useState } from "react";
import { Check } from "lucide-react";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { LANDING_COPY } from "@/lib/landingCopy";
import { NO_SOURCE_HINT } from "@/lib/reader";

const copy = LANDING_COPY.isolation;
const REFUSAL = LANDING_SAMPLES[2].answer;

export function IsolationDemoSection() {
  const [orgIndex, setOrgIndex] = useState(0);
  const [askOther, setAskOther] = useState(false);
  const org = copy.organizations[orgIndex];
  const other = copy.organizations[(orgIndex + 1) % copy.organizations.length];

  return (
    <section id="du-lieu-tach-rieng" className="lp-section lp-section--field">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <p className="lp-lead">{copy.lead}</p>
        <div className="lp-demo">
          <ul className="lp-orgs">
            {copy.organizations.map((item, index) => (
              <li key={item.name}>
                <button type="button" aria-pressed={index === orgIndex} onClick={() => setOrgIndex(index)}>
                  <strong>{item.name}</strong>
                  {index === orgIndex && <Check size={20} aria-hidden="true" />}
                  {item.files.map((file) => <span key={file} className="lp-file">{file}</span>)}
                </button>
              </li>
            ))}
          </ul>
          <div className="lp-result">
            <div className="lp-toggle" role="group" aria-label="Câu hỏi thử">
              <button type="button" aria-pressed={!askOther} onClick={() => setAskOther(false)}>Hỏi về tài liệu của mình</button>
              <button type="button" aria-pressed={askOther} onClick={() => setAskOther(true)}>Hỏi về tài liệu của {other.name}</button>
            </div>
            <div aria-live="polite">
              <p className="lp-result__question">{askOther ? other.question : org.question}</p>
              {askOther ? (
                <>
                  <p>{REFUSAL}</p>
                  <p className="lp-result__detail">{NO_SOURCE_HINT}</p>
                  <p className="lp-result__check"><Check size={18} aria-hidden="true" />Không tìm trong kho của {other.name}.</p>
                </>
              ) : (
                <>
                  <p>{org.answer} <span className="docite-citation-number">1</span></p>
                  <blockquote>
                    <p><mark>{org.passage}</mark></p>
                    <footer>{org.files[0]}, trang {org.page}</footer>
                  </blockquote>
                </>
              )}
            </div>
          </div>
        </div>
        <p className="lp-measured">{copy.measured}</p>
      </div>
    </section>
  );
}
