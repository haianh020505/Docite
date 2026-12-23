import { useEffect, useRef, useState } from "react";
import { Bot, FileText, FolderOpen, MessageSquare, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import ChatInput from "@/components/chat/ChatInput";
import ConversationHistory from "@/components/chat/ConversationHistory";
import MessageBubble from "@/components/chat/MessageBubble";
import NewConversationButton from "@/components/chat/NewConversationButton";
import { LANDING_COPY } from "@/lib/landingCopy";
import type { ChatMessage, ChatSession } from "@/lib/types";

type DemoState =
  | "upload_idle"
  | "file_explorer_open"
  | "file_selected"
  | "uploading"
  | "upload_success"
  | "chat_empty"
  | "conversation_created"
  | "typing_question"
  | "question_sent"
  | "ai_thinking"
  | "answer_ready"
  | "citation_expanded";

type TargetName = "dropzone" | "file" | "open" | "newChat" | "input" | "send" | "citation";

const QUESTION = LANDING_COPY.heroShowcase.question;
const ANSWER = LANDING_COPY.heroShowcase.answer;
const DURATIONS: Record<DemoState, number> = {
  upload_idle: 1300,
  file_explorer_open: 900,
  file_selected: 850,
  uploading: 1400,
  upload_success: 1100,
  chat_empty: 900,
  conversation_created: 700,
  typing_question: QUESTION.length * 35 + 650,
  question_sent: 550,
  ai_thinking: 1200,
  answer_ready: 1400,
  citation_expanded: 4200,
};
const STATE_ORDER: DemoState[] = ["upload_idle", "file_explorer_open", "file_selected", "uploading", "upload_success", "chat_empty", "conversation_created", "typing_question", "question_sent", "ai_thinking", "answer_ready", "citation_expanded"];
const TARGETS: Partial<Record<DemoState, TargetName>> = {
  upload_idle: "dropzone",
  file_explorer_open: "file",
  file_selected: "open",
  upload_success: "newChat",
  chat_empty: "newChat",
  conversation_created: "input",
  typing_question: "input",
  question_sent: "send",
  answer_ready: "citation",
  citation_expanded: "citation",
};

function typewriter(text: string, elapsed: number) {
  return text.slice(0, Math.min(text.length, Math.floor(Math.max(0, elapsed) / 35)));
}

function stateForStep(step: number): DemoState {
  return ["upload_idle", "chat_empty", "typing_question", "answer_ready"][step] as DemoState;
}

function SimulatedCursor({ targetRef, containerRef, pressed }: { targetRef: React.RefObject<HTMLElement | null>; containerRef: React.RefObject<HTMLDivElement | null>; pressed: boolean }) {
  const [position, setPosition] = useState({ x: 16, y: 12 });

  useEffect(() => {
    const update = () => {
      const target = targetRef.current;
      const container = containerRef.current;
      if (!target || !container) return;
      const targetRect = target.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      setPosition({
        x: targetRect.left - containerRect.left + targetRect.width * 0.58,
        y: targetRect.top - containerRect.top + targetRect.height * 0.55,
      });
    };
    update();
    window.addEventListener("resize", update);
    const frame = window.requestAnimationFrame(update);
    return () => {
      window.removeEventListener("resize", update);
      window.cancelAnimationFrame(frame);
    };
  }, [targetRef, containerRef, pressed]);

  return (
    <span className={`docite-showcase__cursor ${pressed ? "is-pressed" : ""}`} style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }} aria-hidden="true">
      <svg viewBox="0 0 24 30" role="presentation"><path d="M3 2.5 20.5 19l-7.2.8 4.4 7.1-3.2 1.8-4.3 5.5-1.8-2.1Z" fill="white" stroke="var(--color-brand-primary)" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      {pressed && <i className="docite-showcase__click-ring" />}
    </span>
  );
}

function DemoExplorer({ selected, fileRef, openRef, onSelect, onOpen, onCancel }: { selected: boolean; fileRef: React.RefObject<HTMLButtonElement | null>; openRef: React.RefObject<HTMLButtonElement | null>; onSelect: () => void; onOpen: () => void; onCancel: () => void }) {
  const files = [
    [LANDING_COPY.heroShowcase.fileName, LANDING_COPY.heroShowcase.fileSize],
    [LANDING_COPY.heroShowcase.secondFileName, LANDING_COPY.heroShowcase.secondFileSize],
    [LANDING_COPY.heroShowcase.thirdFileName, LANDING_COPY.heroShowcase.thirdFileSize],
  ];
  return (
    <div className="docite-showcase__explorer" role="dialog" aria-label={LANDING_COPY.heroShowcase.fileExplorer}>
      <div className="docite-showcase__explorer-head"><FolderOpen size={14} aria-hidden="true" /><strong>{LANDING_COPY.heroShowcase.fileExplorer}</strong><span>− □</span></div>
      <div className="docite-showcase__explorer-toolbar">‹ › ↑ <span>{LANDING_COPY.heroShowcase.fileExplorerLocation}</span></div>
      <div className="docite-showcase__explorer-body">
        <nav aria-label="Điều hướng thư mục"><strong>{LANDING_COPY.heroShowcase.fileExplorerNav}</strong><span>{LANDING_COPY.heroShowcase.fileExplorerRecent}</span><span>{LANDING_COPY.heroShowcase.fileExplorerDesktop}</span></nav>
        <div className="docite-showcase__explorer-list">
          {files.map(([name, size], index) => <button key={name} ref={index === 0 ? fileRef : undefined} type="button" className={`docite-showcase__explorer-file ${selected && index === 0 ? "is-selected" : ""}`} onClick={index === 0 ? onSelect : undefined}><FileText size={17} aria-hidden="true" /><span>{name}</span><small>{size}</small></button>)}
        </div>
      </div>
      <div className="docite-showcase__explorer-footer"><span>{selected ? LANDING_COPY.heroShowcase.fileName : ""}</span><button type="button" onClick={onCancel}>{LANDING_COPY.heroShowcase.fileExplorerCancel}</button><button ref={openRef} type="button" disabled={!selected} onClick={onOpen}>{LANDING_COPY.heroShowcase.fileExplorerOpen}</button></div>
    </div>
  );
}

export function HeroSection() {
  const copy = LANDING_COPY.heroShowcase;
  const [state, setState] = useState<DemoState>("upload_idle");
  const [elapsed, setElapsed] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [selectedFile, setSelectedFile] = useState(false);
  const [citationOpen, setCitationOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<{ name: string; size: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const newChatRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const citationRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const targetRef = ({ dropzone: dropzoneRef, file: fileRef, open: openRef, newChat: newChatRef, input: inputRef, send: sendRef, citation: citationRef }[TARGETS[state] ?? "dropzone"] as unknown as React.RefObject<HTMLElement | null>);
  const currentTarget = TARGETS[state];
  const isExplorerOpen = state === "file_explorer_open" || state === "file_selected";
  const hasDocument = ["uploading", "upload_success", "chat_empty", "conversation_created", "typing_question", "question_sent", "ai_thinking", "answer_ready", "citation_expanded"].includes(state);
  const hasConversation = ["conversation_created", "typing_question", "question_sent", "ai_thinking", "answer_ready", "citation_expanded"].includes(state);
  const question = state === "typing_question" ? typewriter(QUESTION, elapsed) : ["question_sent", "ai_thinking", "answer_ready", "citation_expanded"].includes(state) ? QUESTION : "";
  const answer = state === "citation_expanded" ? ANSWER : state === "answer_ready" ? typewriter(ANSWER, elapsed - 500) : "";
  const answerComplete = state === "citation_expanded" || (state === "answer_ready" && answer.length >= ANSWER.length);
  const citation = { docName: copy.fileName, page: 12, section: copy.citationSection, excerpt: copy.citationExcerpt };
  const demoSession: ChatSession = { id: "demo", tenant_id: "demo", title: "Thử việc · phiên mới", messages: [] };
  const demoMessages: ChatMessage[] = [
    ...(question ? [{ id: "question", role: "user" as const, content: question }] : []),
    ...(answer ? [{ id: "answer", role: "assistant" as const, content: answer, citations: [citation] }] : []),
  ];

  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setElapsed((current) => {
        const next = current + 100;
        if (next < DURATIONS[state]) return next;
        const index = STATE_ORDER.indexOf(state);
        const nextState = STATE_ORDER[(index + 1) % STATE_ORDER.length];
        if (nextState === "upload_idle") {
          setSelectedFile(false);
          setUploadedFile(null);
          setCitationOpen(false);
        }
        if (state === "file_selected") setSelectedFile(true);
        if (state === "uploading") setUploadedFile({ name: copy.fileName, size: copy.fileSize });
        if (state === "answer_ready") setCitationOpen(false);
        if (state === "citation_expanded") setCitationOpen(true);
        setState(nextState);
        return 0;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [autoPlay, copy.fileName, copy.fileSize, state]);

  useEffect(() => {
    if (state === "conversation_created") inputRef.current?.focus({ preventScroll: true });
  }, [state]);

  function goToStep(step: number) {
    setAutoPlay(false);
    setCitationOpen(step === 3);
    setSelectedFile(step > 0);
    setUploadedFile(step > 0 ? { name: copy.fileName, size: copy.fileSize } : null);
    setElapsed(step === 2 ? DURATIONS.typing_question : 0);
    setState(step === 3 ? "citation_expanded" : stateForStep(step));
  }

  function handleRealFile(file?: File) {
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) return;
    setUploadedFile({ name: file.name, size: `${(file.size / (1024 * 1024)).toFixed(1)} MB` });
    setSelectedFile(true);
    setState("uploading");
    setElapsed(0);
  }

  function resetAutoPlay() {
    setAutoPlay(true);
    setState("upload_idle");
    setElapsed(0);
    setSelectedFile(false);
    setUploadedFile(null);
    setCitationOpen(false);
  }

  const stageLabel = state === "uploading" ? copy.processingHint : state === "ai_thinking" ? copy.searching : state === "citation_expanded" ? copy.citationInspected : "";

  return (
    <section className="docite-hero">
      <div className="docite-hero__visual" aria-hidden="true"><svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="presentation"><defs><linearGradient id="docite-ribbon-cobalt" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#93C5FD" stopOpacity="0.12" /><stop offset="42%" stopColor="#1D4ED8" stopOpacity="0.2" /><stop offset="74%" stopColor="#DBEAFE" stopOpacity="0.14" /><stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.04" /></linearGradient><linearGradient id="docite-ribbon-teal" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stopColor="#0D9488" stopOpacity="0.06" /><stop offset="40%" stopColor="#2DD4BF" stopOpacity="0.12" /><stop offset="72%" stopColor="#CCFBF1" stopOpacity="0.18" /><stop offset="100%" stopColor="#5EEAD4" stopOpacity="0.06" /></linearGradient></defs><path className="docite-hero__ribbon docite-hero__ribbon--soft" d="M-160 720 C180 590 280 350 640 210 C1010 66 1215 150 1390 410 C1510 590 1580 694 1790 710 L1790 930 L-160 930 Z" fill="url(#docite-ribbon-cobalt)" /><path className="docite-hero__ribbon docite-hero__ribbon--one" d="M-120 780 C220 645 260 400 610 246 C904 117 1152 91 1290 292 C1402 455 1376 650 1680 735" fill="none" stroke="url(#docite-ribbon-cobalt)" strokeWidth="118" strokeLinecap="round" /><path className="docite-hero__ribbon docite-hero__ribbon--two" d="M90 890 C390 720 482 536 750 405 C1023 271 1175 322 1287 485 C1380 621 1455 675 1700 600" fill="none" stroke="url(#docite-ribbon-teal)" strokeWidth="88" strokeLinecap="round" /></svg><span className="docite-hero__glow docite-hero__glow--left" /><span className="docite-hero__glow docite-hero__glow--right" /></div>
      <div className="docite-hero__inner">
        <div className="docite-hero__copy"><h1 className="docite-hero__title">Trợ lý AI hỏi đáp tài liệu <strong>có nguồn cho tổ chức.</strong></h1></div>
        <div className="docite-hero__cta-group"><Link to="/auth?tab=register" className="docite-btn docite-btn--shimmer docite-btn--lg"><span className="docite-btn__shimmer" aria-hidden="true"><i /></span><span className="relative">{LANDING_COPY.heroCta}</span></Link></div>
        <div ref={containerRef} className="docite-hero__showcase" aria-label="Mô phỏng tương tác quy trình hỏi đáp Docite">
          <div className="docite-showcase__controls" role="tablist" aria-label="Các bước trong quy trình Docite">{copy.steps.map((label, index) => <button key={label} type="button" role="tab" aria-selected={stateForStep(index) === state} onClick={() => goToStep(index)} className={`docite-showcase__step ${stateForStep(index) === state ? "docite-showcase__step--active" : ""}`}><span>{index + 1}. {label}</span><i /></button>)}</div>
          <div className="docite-showcase__mode"><span>{autoPlay ? copy.autoPlay : copy.manualMode}</span><button type="button" onClick={autoPlay ? () => setAutoPlay(false) : resetAutoPlay}>{autoPlay ? copy.pause : copy.resume}</button></div>
          <div className="docite-hero__window-bar" aria-hidden="true"><span className="docite-hero__window-dot bg-[#fb7185]" /><span className="docite-hero__window-dot bg-[#fbbf24]" /><span className="docite-hero__window-dot bg-[#34d399]" /><span className="docite-hero__window-title">Không gian làm việc / Trợ lý tài liệu</span></div>
          <div className="docite-hero__dashboard">
            <div className="docite-hero__rail"><div className="docite-showcase__rail-head"><p className="docite-hero__dashboard-label">{copy.organizationSpace}</p><button ref={newChatRef} type="button" className="docite-showcase__new-chat" aria-label={copy.newChat}><Plus size={13} aria-hidden="true" /></button></div><div className="docite-showcase__workspace-link"><MessageSquare size={14} aria-hidden="true" />{copy.assistant}</div><p className="docite-hero__dashboard-label docite-showcase__history-label">Lịch sử trò chuyện</p><ConversationHistory sessions={hasConversation ? [demoSession] : []} selectedId={hasConversation ? "demo" : null} compact /></div>
            <div className="docite-hero__main"><div className="docite-hero__conversation">
              {state === "upload_idle" && <div ref={dropzoneRef} className={`docite-showcase__dropzone ${dragging ? "docite-showcase__dropzone--dragging" : ""}`} onClick={() => setState("file_explorer_open")} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); handleRealFile(event.dataTransfer.files[0]); }}><input ref={fileInputRef} className="docite-showcase__file-input" type="file" accept="application/pdf" onChange={(event) => handleRealFile(event.target.files?.[0])} /><button type="button" className="docite-showcase__upload-icon" onClick={() => setState("file_explorer_open")} aria-label={copy.uploadPrompt}><FileText size={22} aria-hidden="true" /></button><strong>{copy.uploadPrompt}</strong><span>{copy.uploadHint}</span><p className="docite-showcase__quota">{copy.quotaBefore}</p></div>}
              {hasDocument && state !== "upload_idle" && <div className="docite-showcase__document-result"><FileText size={20} aria-hidden="true" /><div><strong>{uploadedFile?.name ?? copy.fileName}</strong><span>{uploadedFile?.size ?? copy.fileSize} · <b className={state === "uploading" ? "docite-showcase__processing" : "docite-showcase__ready"}>{state === "uploading" ? copy.processing : copy.ready}</b></span><small>{state === "uploading" ? copy.processingHint : copy.quotaAfter}</small></div></div>}
              {state === "chat_empty" && <div className="docite-showcase__empty-chat"><Bot size={28} aria-hidden="true" /><strong>{copy.emptyChat}</strong><span>{copy.emptyChatHint}</span><NewConversationButton onClick={() => setState("conversation_created")} /></div>}
              {hasConversation && <div className="docite-showcase__messages">{demoMessages.map((message) => <div key={message.id} ref={message.citations?.length ? citationRef : undefined}><MessageBubble message={message} citationOpen={citationOpen} onCitationClick={() => setCitationOpen(true)} /></div>)}{state === "ai_thinking" && <div className="docite-showcase__searching" role="status">{copy.searching}</div>}</div>}
              {state === "conversation_created" || state === "typing_question" || state === "question_sent" || state === "ai_thinking" || state === "answer_ready" || state === "citation_expanded" ? <ChatInput value={question} onChange={() => undefined} onSubmit={() => setState("question_sent")} placeholder={copy.composerPlaceholder} inputRef={inputRef} demo /> : null}
              {stageLabel && <small className="docite-showcase__stage-label">{stageLabel}</small>}
            </div></div>
            <aside className="docite-hero__sources" aria-label={copy.relatedSources}><p className="docite-hero__dashboard-label">{copy.relatedSources}</p>{answerComplete && citationOpen ? <div className="docite-hero__source-card docite-hero__source-card--active"><FileText size={15} aria-hidden="true" /><strong>{copy.sourceTitle}</strong><span>{copy.sourceMeta}</span><small>{copy.citationExcerpt}</small></div> : <div className="docite-showcase__empty-source"><FolderOpen size={22} aria-hidden="true" /><strong>{copy.emptySources}</strong><span>{copy.emptySourcesHint}</span></div>}</aside>
          </div>
          {isExplorerOpen && <DemoExplorer selected={selectedFile} fileRef={fileRef} openRef={openRef} onSelect={() => { setSelectedFile(true); setState("file_selected"); setElapsed(0); }} onOpen={() => { setState("uploading"); setElapsed(0); }} onCancel={() => setState("upload_idle")} />}
          {currentTarget && <SimulatedCursor targetRef={targetRef} containerRef={containerRef} pressed={state === "file_selected" || state === "question_sent" || state === "citation_expanded"} />}
        </div>
      </div>
    </section>
  );
}
