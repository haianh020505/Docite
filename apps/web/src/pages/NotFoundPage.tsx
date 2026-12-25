import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center gap-4 px-6">
      <DociteLogo />
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Không có trang này.</h1>
      <p className="text-[var(--docite-ink-soft)]">Địa chỉ có thể đã đổi hoặc gõ nhầm.</p>
      <Link to="/" className="docite-btn docite-btn--primary docite-btn--md mt-2">Về trang chủ</Link>
    </main>
  );
}
