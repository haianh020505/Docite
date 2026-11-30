import { ArrowRight, Check, FileText, Filter, MessageSquare, UploadCloud } from "lucide-react";
import CitationChip from "@/components/CitationChip";
import { LANDING_COPY } from "@/lib/landingCopy";

const STEP_ICONS = [UploadCloud, Filter, MessageSquare];

export function StepsSection() {
  const copy = LANDING_COPY.howItWorks;

  return (
    <section id="cach-hoat-dong" className="docite-steps-section scroll-mt-24 border-b border-[#e8e7ee] bg-[#fafafe] px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-[1180px]">
        <div className="mb-12 max-w-2xl">
          <div className="docite-badge mb-3">{copy.badge}</div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#16152a] sm:text-4xl">{copy.title}</h2>
          <p className="mt-4 text-sm leading-relaxed text-[#55526b] sm:text-base">
            Từ kho tài liệu riêng đến câu trả lời có thể kiểm chứng — mỗi chặng đều có giới hạn và tín hiệu rõ ràng.
          </p>
        </div>

        <div className="docite-steps-grid">
          {copy.steps.map((step, index) => {
            const Icon = STEP_ICONS[index];
            return (
              <article key={step.number} className="docite-process-card">
                <div className="docite-process-card__head">
                  <div className="docite-process-card__icon" aria-hidden="true"><Icon size={19} /></div>
                  <span className="docite-process-card__number">{step.number}</span>
                </div>
                <span className="docite-process-card__actor">{step.actor}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>

                {"quota" in step && (
                  <div className="docite-process-demo" aria-label="Minh họa hạn mức và trạng thái tài liệu">
                    <div className="docite-process-demo__label"><FileText size={14} aria-hidden="true" /><span>{step.quota}</span></div>
                    <div className="docite-process-progress" aria-hidden="true"><span /></div>
                    <div className="docite-process-statuses"><span><i className="is-processing" />{step.processing}</span><ArrowRight size={12} aria-hidden="true" /><span><i className="is-ready" />{step.ready}</span></div>
                  </div>
                )}

                {"filter" in step && (
                  <div className="docite-process-demo docite-process-demo--filter" aria-label="Minh họa luồng kiểm tra nguồn">
                    <div className="docite-process-flow"><span>{step.filter}</span><ArrowRight size={12} aria-hidden="true" /><span>{step.check}</span><ArrowRight size={12} aria-hidden="true" /><span>{step.refusal}</span></div>
                  </div>
                )}

                {"citation" in step && (
                  <div className="docite-process-demo docite-process-demo--citation" aria-label="Minh họa trích dẫn nguồn">
                    <CitationChip citation={{ docName: step.citation.split(" · ")[0], page: 18, section: "Chính sách nội bộ", excerpt: step.excerpt }} />
                    <div className="docite-process-excerpt"><Check size={13} aria-hidden="true" />{step.excerpt}</div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
