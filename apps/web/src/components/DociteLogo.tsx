import React from "react";

export interface DociteLogoProps {
  /** "full": Icon + chữ Docite (dùng cho Sidebar, trang Login)
   *  "mark": Chỉ riêng Icon (dùng cho Mobile header, Favicon, trạng thái thu gọn) */
  variant?: "full" | "mark";
  /** Kích thước chiều cao của logo */
  size?: "sm" | "md" | "lg";
  className?: string;
  /** Tùy chọn giao diện: 'light' (mặc định) cho nền sáng, 'dark' cho nền tối (ví dụ: Sidebar) */
  theme?: "light" | "dark";
}

const sizeMap = {
  sm: { icon: 24, text: "text-lg" },
  md: { icon: 32, text: "text-xl" },
  lg: { icon: 42, text: "text-3xl" },
};

export const DociteLogo: React.FC<DociteLogoProps> = ({
  variant = "full",
  size = "md",
  className = "",
  theme = "light",
}) => {
  const currentSize = sizeMap[size];

  return (
    <div
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      aria-label="Docite"
    >
      <svg
        width={currentSize.icon}
        height={currentSize.icon}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        {/* Lớp trang sau: Đại diện cho cấu trúc Multi-tenant & Kho tài liệu */}
        <rect
          x="6"
          y="10"
          width="26"
          height="32"
          rx="5"
          fill="#0D9488"
          fillOpacity="0.22"
        />
        <rect
          x="9"
          y="7"
          width="26"
          height="32"
          rx="5"
          fill="#0D9488"
        />

        {/* Lớp trang chính (Document): Tông Deep Cobalt chuẩn B2B */}
        <path
          d="M14 11C14 8.23858 16.2386 6 19 6H31L40 15V37C40 39.7614 37.7614 42 35 42H19C16.2386 42 14 39.7614 14 37V11Z"
          fill="#1E3A8A"
        />

        {/* Nếp gấp trang giấy (Folded Corner) */}
        <path
          d="M31 6L40 15H34C32.3431 15 31 13.6569 31 12V6Z"
          fill="#3B82F6"
        />

        {/* Các dòng nội dung chunk tài liệu */}
        <rect x="19" y="25" width="16" height="2.5" rx="1.25" fill="#93C5FD" />
        <rect x="19" y="30.5" width="14" height="2.5" rx="1.25" fill="#93C5FD" />
        <rect x="19" y="36" width="10" height="2.5" rx="1.25" fill="#60A5FA" />

        {/* Dấu ngoặc kép trích dẫn (Citation Mark) nổi bật bằng màu Teal */}
        <path
          d="M21.5 13C19.8431 13 18.5 14.3431 18.5 16C18.5 17.6569 19.8431 19 21.5 19C21.5 20.3 20.4 21.2 19.2 21.6L19.8 23C22.1 22.3 23.8 20.2 23.8 17.2V16C23.8 14.3431 22.7703 13 21.5 13ZM27.8 13C26.1431 13 24.8 14.3431 24.8 16C24.8 17.6569 26.1431 19 27.8 19C27.8 20.3 26.7 21.2 25.5 21.6L26.1 23C28.4 22.3 30.1 20.2 30.1 17.2V16C30.1 14.3431 29.0703 13 27.8 13Z"
          fill="#2DD4BF"
        />
      </svg>

      {variant === "full" && (
        <span
          className={`font-bold tracking-tight leading-none ${currentSize.text}`}
        >
          <span className={theme === "dark" ? "text-white" : "text-[#1E3A8A]"}>Doc</span>
          <span className={theme === "dark" ? "text-[#2DD4BF]" : "text-[#0D9488]"}>ite</span>
        </span>
      )}
    </div>
  );
};

export default DociteLogo;

