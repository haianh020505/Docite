import { useState } from "react";
import { Bot, FileText, FolderOpen, MessageSquare, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import ChatInput from "@/components/chat/ChatInput";
import ConversationHistory from "@/components/chat/ConversationHistory";
import MessageBubble from "@/components/chat/MessageBubble";
import NewConversationButton from "@/components/chat/NewConversationButton";
import { LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.heroShowcase;
const CITATION = { docName: copy.fileName, page: 12, section: copy.citationSection, excerpt: copy.citationExcerpt };

export function HeroSection() {
  const [step, setStep] = useState(3); // index in copy.steps
  const [citationOpen, setCitationOpen] = useState(true);
  const asked = step >= 2;

  return (
    <section className="docite-hero">
      <div className="docite-hero__visual" aria-hidden="true"><svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="presentation"><defs><linearGradient id="docite-ribbon-cobalt" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#93C5FD" stopOpacity="0.12" /><stop offset="42%" stopColor="#1D4ED8" stopOpacity="0.2" /><stop offset="74%" stopColor="#DBEAFE" stopOpacity="0.14" /><stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.04" /></linearGradient><linearGradient id="docite-ribbon-teal" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stopColor="#0D9488" stopOpacity="0.06" /><stop offset="40%" stopColor="#2DD4BF" stopOpacity="0.12" /><stop offset="72%" stopColor="#CCFBF1" stopOpacity="0.18" /><stop offset="100%" stopColor="#5EEAD4" stopOpacity="0.06" /></linearGradient></defs><path className="docite-hero__ribbon docite-hero__ribbon--soft" d="M-160 720 C180 590 280 350 640 210 C1010 66 1215 150 1390 410 C1510 590 1580 694 1790 710 L1790 930 L-160 930 Z" fill="url(#docite-ribbon-cobalt)" /><path className="docite-hero__ribbon docite-hero__ribbon--one" d="M-120 780 C220 645 260 400 610 246 C904 117 1152 91 1290 292 C1402 455 1376 650 1680 735" fill="none" stroke="url(#docite-ribbon-cobalt)" strokeWidth="118" strokeLinecap="round" /><path className="docite-hero__ribbon docite-hero__ribbon--two" d="M90 890 C390 720 482 536 750 405 C1023 271 1175 322 1287 485 C1380 621 1455 675 1700 600" fill="none" stroke="url(#docite-ribbon-teal)" strokeWidth="88" strokeLinecap="round" /></svg><span className="docite-hero__glow docite-hero__glow--left" /><span className="docite-hero__glow docite-hero__glow--right" /></div>
      <div className="docite-hero__inner">
        <div className="docite-hero__copy"><h1 className="docite-hero__title">Trợ lý AI hỏi đáp tài liệu <strong>có nguồn cho tổ chức.</strong></h1></div>
        <div className="docite-hero__cta-group"><Link to="/auth?tab=register" className="docite-btn docite-btn--shimmer docite-btn--lg"><span className="docite-btn__shimmer" aria-hidden="true"><i /></span><span className="relative">{LANDING_COPY.heroCta}</span></Link></div>
        <div className="docite-hero__showcase">
          <div className="docite-showcase__controls" role="group" aria-label="Các bước trong quy trình Docite">
            {copy.steps.map((label, index) => (
              <button key={label} type="button" aria-pressed={step === index} onClick={() => setStep(index)} className={`docite-showcase__step ${step === index ? "docite-showcase__step--active" : ""}`}>
                <span>{index + 1}. {label}</span>
                {step === index && <i />}
              </button>
            ))}
          </div>
          <div className="docite-hero__window-bar" aria-hidden="true"><span className="docite-hero__window-dot bg-[#fb7185]" /><span className="docite-hero__window-dot bg-[#fbbf24]" /><span className="docite-hero__window-dot bg-[#34d399]" /><span className="docite-hero__window-title">Không gian làm việc / Trợ lý tài liệu</span></div>
          <div className="docite-hero__dashboard">
            <div className="docite-hero__rail" inert>
              <div className="docite-showcase__rail-head"><p className="docite-hero__dashboard-label">{copy.organizationSpace}</p><span className="docite-showcase__new-chat"><Plus size={13} /></span></div>
              <div className="docite-showcase__workspace-link"><MessageSquare size={14} />{copy.assistant}</div>
              <p className="docite-hero__dashboard-label docite-showcase__history-label">Lịch sử trò chuyện</p>
              <ConversationHistory sessions={asked ? [{ id: "demo", title: "Thử việc · phiên mới", messages: [] }] : []} selectedId="demo" compact />
            </div>
            <div className="docite-hero__main"><div className="docite-hero__conversation">
              {step === 0 && (
                <div className="docite-showcase__dropzone">
                  <span className="docite-showcase__upload-icon"><FileText size={22} aria-hidden="true" /></span>
                  <strong>{copy.uploadPrompt}</strong>
                  <span>{copy.uploadHint}</span>
                  <p className="docite-showcase__quota">{copy.quotaBefore}</p>
                </div>
              )}
              {step === 1 && (
                <>
                  <div className="docite-showcase__document-result">
                    <FileText size={20} aria-hidden="true" />
                    <div>
                      <strong>{copy.fileName}</strong>
                      <span>{copy.fileSize} · <b className="docite-showcase__ready">{copy.ready}</b></span>
                      <small>{copy.quotaAfter}</small>
                    </div>
                  </div>
                  <div className="docite-showcase__empty-chat">
                    <Bot size={28} aria-hidden="true" />
                    <strong>{copy.emptyChat}</strong>
                    <span>{copy.emptyChatHint}</span>
                    <NewConversationButton onClick={() => setStep(2)} />
                  </div>
                </>
              )}
              {asked && (
                <>
                  <div className="docite-showcase__messages">
                    <MessageBubble message={{ id: "question", role: "user", content: copy.question }} />
                    {step === 3 && <MessageBubble message={{ id: "answer", role: "assistant", content: copy.answer, citations: [CITATION] }} citationOpen={citationOpen} onCitationClick={() => setCitationOpen((open) => !open)} />}
                  </div>
                  <ChatInput value="" placeholder={copy.composerPlaceholder} readOnly demo />
                </>
              )}
            </div></div>
            <aside className="docite-hero__sources" aria-label={copy.relatedSources}>
              <p className="docite-hero__dashboard-label">{copy.relatedSources}</p>
              {step === 3
                ? <div className="docite-hero__source-card docite-hero__source-card--active"><FileText size={15} aria-hidden="true" /><strong>{copy.fileName}</strong><span>{copy.sourceMeta}</span><small>{copy.citationExcerpt}</small></div>
                : <div className="docite-showcase__empty-source"><FolderOpen size={22} aria-hidden="true" /><strong>{copy.emptySources}</strong><span>{copy.emptySourcesHint}</span></div>}
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
