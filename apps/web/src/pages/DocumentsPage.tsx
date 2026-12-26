import { useEffect, useMemo, useRef, useState } from "react";
import { UploadCloud, FileText, Trash2, Search, Filter, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  backendDeleteDocument,
  backendDocuments,
  backendSetDocumentType,
  backendUploadDocument,
} from "@/lib/backendApi";
import { apiErrorMessage, getSession } from "@/lib/auth";
import { LIMITS } from "@/config/limits";
import { formatMB } from "@/lib/format";
import type { DocItem, DocType, Session } from "@/lib/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import DocumentReader from "@/components/DocumentReader";
import { Pagination } from "@/components/Pagination";

const PAGE_SIZE = 5;
const POLL_MS = 3000;

const DOC_TYPE_LABELS: Record<DocType, string> = {
  legal: "Văn bản pháp quy / quy chế / hợp đồng",
  report: "Báo cáo / tài liệu nhiều bảng",
  slides: "Slide trình chiếu",
  general: "Khác",
};

function docTypeLabel(docType: DocType | null) {
  return docType ? DOC_TYPE_LABELS[docType] : "Tự động nhận diện";
}

function docTypeText(d: DocItem) {
  return d.docType === null && d.chunkMethod ? `Tự động · ${docTypeLabel(d.chunkMethod)}` : docTypeLabel(d.docType);
}

function DocTypeOptions({ autoLabel }: { autoLabel: string }) {
  return (
    <>
      <option value="">{autoLabel}</option>
      {(Object.keys(DOC_TYPE_LABELS) as DocType[]).map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}
    </>
  );
}

function DocumentName({ doc, onOpen, className }: { doc: DocItem; onOpen: (doc: DocItem) => void; className?: string }) {
  if (doc.status !== "Ready") return <span className={className}>{doc.name}</span>;
  return <button type="button" onClick={() => onOpen(doc)} className={`docite-document-link ${className ?? ""}`}>{doc.name}</button>;
}

export default function DocumentsPage() {
  const [session, setSession] = useState<Session | null>(() => getSession());
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [quota, setQuota] = useState<{ document_count: number; max_documents: number; storage_used_bytes: number; storage_quota_bytes: number; max_file_bytes: number }>({ document_count: 0, max_documents: LIMITS.maxDocumentsPerOrg, storage_used_bytes: 0, storage_quota_bytes: LIMITS.maxTotalStorageMb * 1024 * 1024, max_file_bytes: LIMITS.maxFileSizeMb * 1024 * 1024 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const docsTableRef = useRef<HTMLElement>(null);
  const [error, setError] = useState<string | null>(null); // the last action failed
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null); // file name
  const requestCount = useRef(0);
  const oldestUseful = useRef(0); // replies to earlier list requests are out of date
  const [notice, setNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<DocItem | null>(null);
  const [reading, setReading] = useState<DocItem | null>(null);
  const [uploadType, setUploadType] = useState<DocType | null>(null);

  function refresh() {
    const s = getSession();
    if (!s) return;
    setSession(s);
    const request = ++requestCount.current;
    void backendDocuments().then((result) => {
      if (request < oldestUseful.current) return;
      oldestUseful.current = request;
      setDocs(result.items);
      setQuota(result.quota);
      setLoaded(true);
      setLoadError(null);
    }).catch((err) => {
      if (request >= oldestUseful.current) setLoadError(apiErrorMessage(err));
    });
  }

  /** After a change, lists asked for before it must not bring the old state back. */
  function dropPendingLists() {
    oldestUseful.current = requestCount.current + 1;
  }

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const processing = docs.some((d) => d.status === "Processing");
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing]);

  const summary = {
    count: quota.document_count,
    totalMB: quota.storage_used_bytes / (1024 * 1024),
  };
  const maxDocuments = quota.max_documents;
  const maxTotalMB = quota.storage_quota_bytes / (1024 * 1024);
  const maxFileMB = quota.max_file_bytes / (1024 * 1024);

  const countPercent = Math.min(100, Math.round((summary.count / maxDocuments) * 100));
  const mbPercent = Math.min(100, Math.round((summary.totalMB / maxTotalMB) * 100));
  const filtered = docs.filter((d) => {
    const okSearch = d.name.toLowerCase().includes(search.toLowerCase());
    const okStatus = statusFilter === "all" || d.status === statusFilter;
    return okSearch && okStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedDocs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  function confirmDeleteDocument() {
    if (!documentToDelete) return;
    backendDeleteDocument(documentToDelete.id).then(() => {
      dropPendingLists();
      setDocs((items) => items.filter((item) => item.id !== documentToDelete.id));
      refresh();
      setReading((open) => (open?.id === documentToDelete.id ? null : open));
      setNotice(`Đã xóa tài liệu "${documentToDelete.name}" và giải phóng ${documentToDelete.sizeText}.`);
    }).catch((err) => setError(apiErrorMessage(err)));
    setDocumentToDelete(null);
  }

  function changeDocumentType(doc: DocItem, docType: DocType | null) {
    setError(null);
    setNotice(null);
    backendSetDocumentType(doc.id, docType).then((updated) => {
      dropPendingLists();
      setDocs((items) => items.map((item) => (item.id === updated.id ? updated : item)));
    }).catch((err) => setError(apiErrorMessage(err)));
  }

  function handleProcessFile(files: FileList) {
    const file = files[0];
    if (!session || uploading || !file) return;
    setError(null);
    setNotice(null);

    if (files.length > LIMITS.maxFilesPerUpload) {
      setError("Mỗi lần chỉ tải lên một tệp.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Chỉ hỗ trợ tệp PDF.");
      return;
    }
    if (file.size > quota.max_file_bytes) {
      setError(`Tệp vượt quá giới hạn ${maxFileMB} MB.`);
      return;
    }

    setUploading(file.name);
    backendUploadDocument(file, uploadType).then((created) => {
      dropPendingLists();
      setDocs((items) => [created, ...items]);
      refresh();
      setPage(1);
      setNotice(`Đã tải lên "${file.name}". Trạng thái sẽ tự cập nhật khi xử lý xong.`);
    }).catch((err) => setError(apiErrorMessage(err))).finally(() => setUploading(null));
  }

  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) handleProcessFile(e.target.files);
    e.target.value = "";
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    if (session?.role !== "admin") return;
    handleProcessFile(e.dataTransfer.files);
  }

  function typeSelect(d: DocItem) {
    return (
      <select
        value={d.docType ?? ""}
        onChange={(e) => changeDocumentType(d, (e.target.value || null) as DocType | null)}
        aria-label={`Loại tài liệu của ${d.name}`}
        className="docite-field pointer-fine:!min-h-[38px] !py-1.5 !px-3 text-xs max-w-[12rem]"
      >
        {/* The automatic option names the type detection applied. */}
        <DocTypeOptions autoLabel={d.docType === null ? docTypeText(d) : docTypeLabel(null)} />
      </select>
    );
  }

  const emptyText = !loaded
    ? null
    : docs.length > 0
      ? ["Không tìm thấy tài liệu", "Thử đổi từ khóa hoặc bộ lọc để xem các tài liệu khác trong kho."]
      : ["Chưa có tài liệu nào", session?.role === "admin" ? "Tải lên tệp PDF đầu tiên để bắt đầu hỏi đáp." : "Liên hệ quản trị viên để tải tài liệu lên."];

  return (
    <div className="docite-page">
      <div className="docite-page__header !pb-3">
        <div className="docite-page__header-copy">
          <p className="docite-page__eyebrow">Kho tài liệu riêng</p>
          <div className="docite-page__title-row">
            <h1 className="docite-page__title">Kho tài liệu tổ chức</h1>
            {session?.role === "admin" && <span className="docite-badge text-xs">Hạn mức 200 MB</span>}
          </div>
          <p className="docite-page__description">
            {session?.role === "admin"
              ? "Quản trị viên tải lên tài liệu PDF. Dữ liệu được trích xuất và cách ly riêng theo tổ chức."
              : "Xem các tài liệu đang được sử dụng làm nguồn tham chiếu cho Chat trong tổ chức."}
          </p>
        </div>
      </div>

      {session?.role === "admin" && (
        <section className="docite-panel docite-quota !p-3.5 sm:!p-4 mb-3 sm:mb-4" aria-labelledby="quota-title">
          <div className="docite-quota__summary">
            <h2 id="quota-title" className="docite-quota__summary-label">Hạn mức kho lưu trữ</h2>
            <span className="docite-quota__summary-value">
              {summary.count} / {maxDocuments} tài liệu · {formatMB(summary.totalMB)} / {maxTotalMB} MB
            </span>
          </div>
          <div className="docite-quota__grid">
            <div className="docite-quota__metric">
              <div className="docite-quota__metric-head">
                <span>Số lượng tài liệu PDF</span>
                <strong>{summary.count} / {maxDocuments}</strong>
              </div>
              <div className="docite-quota__track" role="progressbar" aria-label="Hạn mức số lượng tài liệu" aria-valuemin={0} aria-valuemax={maxDocuments} aria-valuenow={summary.count}>
                <div className="docite-quota__fill" style={{ width: `${countPercent}%` }} />
              </div>
            </div>
            <div className="docite-quota__metric">
              <div className="docite-quota__metric-head">
                <span>Dung lượng đã sử dụng</span>
                <strong>{formatMB(summary.totalMB)} / {maxTotalMB} MB</strong>
              </div>
              <div className="docite-quota__track" role="progressbar" aria-label="Hạn mức dung lượng lưu trữ" aria-valuemin={0} aria-valuemax={maxTotalMB} aria-valuenow={summary.totalMB}>
                <div className="docite-quota__fill docite-quota__fill--teal" style={{ width: `${mbPercent}%` }} />
              </div>
            </div>
          </div>
        </section>
      )}

      {(error ?? loadError) && (
        <div className="docite-notice docite-notice--error mb-3" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error ?? loadError}</span>
        </div>
      )}
      {notice && (
        <div className="docite-notice docite-notice--success mb-3" role="status" aria-live="polite">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {session?.role === "admin" && (
        <div className="flex flex-col sm:flex-row gap-3 mb-3 sm:mb-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={`docite-upload !min-h-[110px] !p-4 flex-1 ${isDragging && !uploading ? "is-dragging" : ""} ${uploading ? "!cursor-progress opacity-70" : ""}`}
          >
            <span className="docite-upload__icon !w-9 !h-9 !mb-1.5"><UploadCloud size={20} aria-hidden="true" /></span>
            <span className="docite-upload__title text-xs sm:text-sm [overflow-wrap:anywhere]" role="status">{uploading ? `Đang tải lên ${uploading}…` : "Kéo-thả tệp PDF vào đây hoặc bấm để chọn tệp"}</span>
            <span className="docite-upload__copy !mt-0.5 text-xs">
              Mỗi tệp tối đa {maxFileMB} MB.
            </span>
            <input type="file" accept=".pdf" disabled={uploading !== null} onChange={onFileInput} className="sr-only" />
          </label>
          <label className="docite-settings__field sm:w-72 sm:self-center">
            <span>Loại tài liệu</span>
            <select
              value={uploadType ?? ""}
              onChange={(e) => setUploadType((e.target.value || null) as DocType | null)}
              className="docite-field w-full min-w-0 px-3 text-xs"
            >
              <DocTypeOptions autoLabel={docTypeLabel(null)} />
            </select>
          </label>
        </div>
      )}

      <div className="docite-filter-bar mb-3 sm:mb-4">
        <div className="docite-filter-bar__search">
          <Search size={16} aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm kiếm theo tên tài liệu…"
            aria-label="Tìm kiếm tài liệu"
            className="docite-field"
          />
        </div>
        <label className="docite-filter-bar__select">
          <Filter size={16} aria-hidden="true" />
          <span className="sr-only">Lọc theo trạng thái</span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="docite-field"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="Ready">Sẵn sàng</option>
            <option value="Processing">Đang xử lý</option>
            <option value="Failed">Lỗi xử lý</option>
          </select>
        </label>
      </div>

      <div className={reading ? "grid items-start gap-5 lg:grid-cols-12" : undefined}>
      {(loaded || !loadError) && <section ref={docsTableRef} className="docite-panel docite-table-shell scroll-mt-6 min-w-0 lg:col-span-7" aria-labelledby="documents-table-title">
        <h2 id="documents-table-title" className="sr-only">Danh sách tài liệu</h2>

        {/* Cards: below 1280px, and beside the reader */}
        <div className={`divide-y divide-slate-100 ${reading ? "" : "xl:hidden"}`}>
          {paginatedDocs.map((d) => (
            <div key={d.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <FileText size={18} className="text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <DocumentName doc={d} onOpen={setReading} className="font-semibold text-sm text-slate-800 [overflow-wrap:anywhere]" />
                    {session?.role === "admin" && d.status === "Ready" ? <div className="mt-1.5">{typeSelect(d)}</div> : <p className="mt-0.5 text-xs text-slate-500">{docTypeText(d)}</p>}
                  </div>
                </div>
                <span className={`docite-status shrink-0 ${d.status === "Ready" ? "docite-status--ready" : d.status === "Processing" ? "docite-status--processing" : "docite-status--failed"}`}>
                  {d.status === "Ready" ? "Sẵn sàng" : d.status === "Processing" ? "Đang xử lý" : "Lỗi xử lý"}
                </span>
              </div>
              {d.status === "Failed" && d.errorMessage && <p className="text-xs text-red-600">{d.errorMessage}</p>}
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                {session?.role === "admin" && (
                  <>
                    <span>{d.sizeText} · {d.uploadDate}</span>
                    <button
                      type="button"
                      onClick={() => setDocumentToDelete(d)}
                      aria-label={`Xóa tài liệu ${d.name}`}
                      className="docite-table__action text-red-600 hover:text-red-700"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>Xóa</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Hidden, not removed, beside the reader: closing it gives the focus back to the name here. */}
        {filtered.length > 0 && <div className={reading ? "hidden" : "hidden xl:block overflow-x-auto"}>
          <table className="docite-table">
            <thead>
              <tr>
                <th scope="col">Tên tài liệu</th>
                {session?.role === "admin" && <th scope="col">Dung lượng</th>}
                {session?.role === "admin" && <th scope="col">Ngày tải lên</th>}
                <th scope="col">Loại tài liệu</th>
                <th scope="col">Trạng thái</th>
                {session?.role === "admin" && <th scope="col" className="text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {paginatedDocs.map((d) => (
                <tr key={d.id}>
                  <td><div className="docite-table__name"><FileText size={16} aria-hidden="true" /><DocumentName doc={d} onOpen={setReading} /></div></td>
                  {session?.role === "admin" && <td className="docite-table__mono">{d.sizeText}</td>}
                  {session?.role === "admin" && <td>{d.uploadDate}</td>}
                  <td>
                    {session?.role === "admin" && d.status === "Ready" ? (
                      typeSelect(d)
                    ) : docTypeText(d)}
                  </td>
                  <td><span className={`docite-status ${d.status === "Ready" ? "docite-status--ready" : d.status === "Processing" ? "docite-status--processing" : "docite-status--failed"}`}>{d.status === "Ready" ? "Sẵn sàng" : d.status === "Processing" ? "Đang xử lý" : "Lỗi xử lý"}</span>{d.status === "Failed" && d.errorMessage && <p className="mt-1 text-xs text-red-600">{d.errorMessage}</p>}</td>
                  {session?.role === "admin" && <td className="text-right">
                    <button
                      type="button"
                      onClick={() => setDocumentToDelete(d)}
                      aria-label={`Xóa tài liệu ${d.name}`}
                      className="docite-table__action"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>Xóa</span>
                    </button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        {!loaded && !loadError && <div className="docite-empty" role="status">Đang tải tài liệu…</div>}
        {emptyText && filtered.length === 0 && (
          <div className="docite-empty">
            <FileText size={24} aria-hidden="true" />
            <strong>{emptyText[0]}</strong>
            <span>{emptyText[1]}</span>
          </div>
        )}
        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemLabel="tài liệu"
          scrollTargetRef={docsTableRef}
        />
      </section>}
      {reading && <DocumentReader documentId={reading.id} filename={reading.name} onClose={() => setReading(null)} className="lg:col-span-5" />}
      </div>

      <ConfirmDialog
        open={documentToDelete !== null}
        titleId="delete-document-title"
        title="Xóa tài liệu này?"
        confirmLabel="Xóa tài liệu"
        onConfirm={confirmDeleteDocument}
        onCancel={() => setDocumentToDelete(null)}
      >
        {documentToDelete && (
          <p>
            Tài liệu <strong>"{documentToDelete.name}"</strong> sẽ bị xóa khỏi kho. Dung lượng {documentToDelete.sizeText} sẽ được giải phóng. Hành động này không thể hoàn tác.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
