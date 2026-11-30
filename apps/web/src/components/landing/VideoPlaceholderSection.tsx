import { Film, Play } from "lucide-react";

export function VideoPlaceholderSection() {
  return (
    <section id="video-demo" className="scroll-mt-24 border-b border-[#e8e7ee] bg-white px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-[960px] text-center">
        <div className="docite-badge mb-3">Xem cách hoạt động</div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#16152a] sm:text-4xl">Video giới thiệu Docite</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#55526b] sm:text-base">Theo dõi quy trình hỏi đáp tài liệu nội bộ và trích dẫn trang chuẩn xác trong chưa đầy 60 giây.</p>
        <div className="relative mt-10 flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#e8e7ee] bg-[#fafafe] p-8 shadow-sm sm:p-14">
          <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(var(--color-brand-primary)_1px,transparent_1px)] [background-size:16px_16px]" />
          <div className="relative z-10 flex max-w-md flex-col items-center"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[var(--color-brand-cite)] bg-[var(--color-brand-cite-bg)] text-[var(--color-brand-cite)] shadow-sm"><Play size={26} className="fill-current" /></div><div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"><Film size={14} /> Video demo sẽ bổ sung sau</div><h3 className="text-lg font-semibold text-[#16152a]">Khung hiển thị video tự chạy 60 giây</h3><p className="mt-2 text-xs leading-relaxed text-[#666] sm:text-sm">Video quay màn hình minh họa luồng tải PDF lên kho riêng, đặt câu hỏi và nhận câu trả lời có dẫn chứng số trang sẽ được bổ sung vào vị trí này.</p></div>
        </div>
      </div>
    </section>
  );
}
