import { useState } from "react";
import { ArrowRightLeft, Building2, CheckCircle2, ShieldAlert } from "lucide-react";

const ORGS = [
  {
    id: "a",
    name: "Tổ chức A",
    files: ["Quy-che-nhan-su.pdf", "Chinh-sach-lam-viec-tu-xa.pdf"],
    ownQuestion: "Thời gian thử việc tối đa là bao lâu?",
    ownAnswer: "60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên, 30 ngày đối với vị trí cần trình độ trung cấp.",
  },
  {
    id: "b",
    name: "Tổ chức B",
    files: ["Bieu-phi-dich-vu-2026.pdf", "Mau-hop-dong-dich-vu.pdf"],
    ownQuestion: "Mức phí tư vấn tính theo giờ tiêu chuẩn là bao nhiêu?",
    ownAnswer: "Chuyên gia phụ trách: 350 USD/giờ, Chuyên viên cao cấp: 220 USD/giờ.",
  },
  {
    id: "c",
    name: "Tổ chức C",
    files: ["Quy-che-dao-tao-2026.pdf", "Huong-dan-hoc-vu.pdf"],
    ownQuestion: "Điều kiện xét hoàn thành chương trình đào tạo gồm những gì?",
    ownAnswer: "Đủ tín chỉ, GPA từ 2.00 trở lên và hoàn thành chuẩn đầu ra ngoại ngữ.",
  },
];

export function IsolationDemoSection() {
  const [orgIndex, setOrgIndex] = useState(0);
  const [mode, setMode] = useState<"own" | "other">("own");
  const org = ORGS[orgIndex];
  const other = ORGS[(orgIndex + 1) % ORGS.length];

  return (
    <section id="demo-isolation" className="scroll-mt-24 border-b border-[var(--docite-rule)] bg-white px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-[1080px]">
        <div className="mb-12 text-center">
          <div className="docite-badge mb-3">Bảo mật multi-tenant</div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--docite-ink)] sm:text-4xl">
            Thử nghiệm demo cách ly dữ liệu A / B / C
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--docite-ink-soft)] sm:text-base">
            Chọn một tổ chức, rồi thử gửi câu hỏi thuộc về kho khác để chứng thực hệ thống không rò rỉ dữ liệu chéo.
          </p>
        </div>

        <div className="grid items-stretch gap-6 md:grid-cols-12">
          {/* Cột trái: Chọn tổ chức */}
          <div className="flex flex-col gap-3 md:col-span-5">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--docite-ink-muted)]">
              Chọn tổ chức giả lập
            </p>
            {ORGS.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOrgIndex(index)}
                className={`w-full rounded-xl border p-4 text-left transition-all duration-200 cursor-pointer ${
                  index === orgIndex
                    ? "border-[var(--color-brand-primary)] bg-[var(--color-brand-cite-bg)] shadow-sm"
                    : "border-[var(--docite-rule)] bg-white hover:bg-[var(--docite-surface-soft)]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Building2
                    size={18}
                    className={index === orgIndex ? "text-[var(--color-brand-primary)]" : "text-[var(--docite-ink-muted)]"}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold text-[var(--docite-ink)]">{item.name}</p>
                </div>
                <p className="mt-1.5 pl-6 font-mono text-xs text-slate-500">{item.files.join(" · ")}</p>
              </button>
            ))}
          </div>

          {/* Cột phải: Cửa sổ kết quả thử nghiệm */}
          <div className="flex flex-col justify-between rounded-2xl border border-[var(--docite-rule)] bg-[var(--docite-surface-soft)] p-6 shadow-sm transition-all duration-200 sm:p-7 md:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--docite-rule)] pb-3.5">
                <span className="text-xs font-semibold text-[var(--docite-ink)]">
                  Phiên thuộc: <strong className="text-[var(--color-brand-primary)]">{org.name}</strong>
                </span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <div className="flex rounded-full border border-[var(--docite-rule)] bg-white p-1 transition-all duration-200" role="group" aria-label="Phạm vi truy vấn">
                    <button
                      type="button"
                      onClick={() => setMode("own")}
                      aria-pressed={mode === "own"}
                      className={`min-h-10 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                        mode === "own"
                          ? "bg-[var(--color-brand-primary)] text-white shadow-xs"
                          : "text-[var(--docite-ink-soft)] hover:bg-[var(--docite-surface-soft)]"
                      }`}
                    >
                      Hỏi kho của mình
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("other")}
                      aria-pressed={mode === "other"}
                      className={`flex min-h-10 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                        mode === "other"
                          ? "bg-[var(--color-brand-primary)] text-white shadow-xs"
                          : "text-[var(--docite-ink-soft)] hover:bg-[var(--docite-surface-soft)]"
                      }`}
                    >
                      <ArrowRightLeft size={13} aria-hidden="true" />
                      <span>Hỏi chéo kho khác</span>
                    </button>
                  </div>
                  <span className="rounded-full border border-[var(--docite-rule)] bg-white px-2.5 py-1 font-mono text-xs text-slate-500">
                    {mode === "own" ? "Nội bộ" : "Truy vấn chéo"}
                  </span>
                </div>
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--docite-ink-muted)]">Câu hỏi đặt ra</p>
                <div className="mt-1.5 rounded-xl border border-[var(--docite-rule)] bg-white p-3.5 text-sm font-medium text-[var(--docite-ink)] shadow-xs">
                  {mode === "own" ? org.ownQuestion : other.ownQuestion}
                </div>
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--docite-ink-muted)]">Kết quả trả về</p>
                <div
                  className={`mt-1.5 rounded-xl border p-4 text-sm leading-relaxed transition-all duration-200 ${
                    mode === "own"
                      ? "border-[var(--docite-rule)] bg-white text-[var(--docite-ink)]"
                      : "border-red-200 bg-red-50/50 text-[var(--docite-ink)]"
                  }`}
                >
                  {mode === "own" ? (
                    <>
                      <p>{org.ownAnswer}</p>
                      <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 size={16} aria-hidden="true" />
                        <span>Trích dẫn hợp lệ từ kho của {org.name}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-[var(--docite-danger)]">
                        Không tìm thấy thông tin liên quan trong tài liệu của {org.name}. Hệ thống không lấy dữ liệu từ {other.name}.
                      </p>
                      <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-red-600">
                        <ShieldAlert size={16} aria-hidden="true" />
                        <span>Đã chặn truy xuất chéo tenant_id</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-6 text-xs italic text-[var(--docite-ink-muted)]">
              * Dữ liệu mẫu minh họa với tổ chức ẩn danh. Người dùng thực tế chỉ nhìn thấy dữ liệu tổ chức của chính mình.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
