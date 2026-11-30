import { FileCheck, ShieldCheck, Target } from "lucide-react";

const FEATURES = [
  { icon: Target, title: "Chống ảo giác", desc: "Không có nguồn thì không trả lời bịa. Nếu thông tin không có trong tài liệu, Docite báo rõ thay vì suy diễn." },
  { icon: ShieldCheck, title: "Cách ly tổ chức tuyệt đối", desc: "Dữ liệu được phân quyền nghiêm ngặt theo tenant_id. Tổ chức A không thể đọc chéo kho của tổ chức B." },
  { icon: FileCheck, title: "Dẫn nguồn minh bạch từng trang", desc: "Mọi câu trả lời có căn cứ đều gắn tên tài liệu PDF và số trang để người dùng kiểm chứng ngay đoạn trích gốc." },
];

export function SecuritySection() {
  return (
    <section id="bao-mat" className="scroll-mt-24 border-b border-[var(--docite-rule)] bg-[var(--docite-surface-soft)] px-4 py-20 sm:px-6"><div className="mx-auto max-w-[1080px]"><div className="mb-14 text-center"><div className="docite-badge mb-3">Bảo mật & trách nhiệm</div><h2 className="text-2xl font-semibold tracking-tight text-[var(--docite-ink)] sm:text-4xl">Bảo mật đa tổ chức & dẫn nguồn chuẩn xác</h2><p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[var(--docite-ink-soft)] sm:text-base">Hệ thống RAG thiết kế cho doanh nghiệp với nguyên tắc cách ly dữ liệu và kiểm soát độ tin cậy rõ ràng.</p></div><div className="grid gap-6 md:grid-cols-3">{FEATURES.map(({ icon: Icon, title, desc }) => <div key={title} className="flex flex-col items-center rounded-2xl border border-[var(--docite-rule)] bg-white p-8 text-center shadow-sm transition-shadow hover:shadow-md"><div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-brand-cite-bg)] text-[var(--color-brand-cite)]"><Icon size={28} /></div><h3 className="text-lg font-semibold text-[var(--docite-ink)]">{title}</h3><p className="mt-2 text-sm leading-relaxed text-[var(--docite-ink-soft)]">{desc}</p></div>)}</div><div className="mt-12 text-center"><a href="#demo-isolation" className="docite-btn docite-btn--secondary docite-btn--md">Xem demo thử hỏi chéo giữa các tổ chức ↓</a></div></div></section>
  );
}
