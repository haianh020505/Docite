import { useState } from "react";
import { ChevronDown } from "lucide-react";

const FAQ_ITEMS = [
  { question: "Dữ liệu PDF của tổ chức tôi có bị lộ sang tổ chức khác không?", answer: "Không. Mỗi tổ chức có không gian tài liệu riêng biệt, mọi truy vấn đều lọc nghiêm ngặt theo phiên đăng nhập. Hỏi chéo sang tài liệu của tổ chức khác sẽ trả về không có nguồn thay vì tiết lộ dữ liệu." },
  { question: "Tôi gia nhập một tổ chức đã có như thế nào?", answer: "Chỉ bằng mã mời do Quản trị viên của tổ chức tạo thủ công và gửi qua kênh nội bộ. Hệ thống không có danh sách tổ chức để chọn và không tự động gửi email mời." },
  { question: "Câu trả lời có đáng tin không?", answer: "Câu trả lời chỉ được tổng hợp từ tài liệu PDF của tổ chức và luôn kèm chip tên tệp cùng số trang. Khi không có nguồn, hệ thống báo rõ thay vì tự suy diễn kiến thức bên ngoài." },
  { question: "Giới hạn tài liệu là bao nhiêu?", answer: "Mỗi tổ chức tối đa 20 tài liệu, mỗi tệp PDF tối đa 20 MB và tổng dung lượng kho là 200 MB. Xóa tài liệu sẽ giải phóng quota ngay." },
];

export function FAQSection() {
  const [openIndex, setOpenIndex] = useState(0);

  return <section id="cau-hoi-thuong-gap" className="scroll-mt-24 docite-section docite-section--surface"><div className="docite-faq"><p className="docite-shead__badge mx-auto mb-4 block w-fit">Giải đáp thắc mắc</p><h2 className="docite-faq__heading">Câu hỏi thường gặp</h2><div className="docite-faq__list">{FAQ_ITEMS.map((item, index) => { const isOpen = openIndex === index; const answerId = `faq-answer-${index}`; return <article key={item.question} className="docite-faq__item"><button type="button" className="docite-faq__question" aria-expanded={isOpen} aria-controls={answerId} onClick={() => setOpenIndex(isOpen ? -1 : index)}><span className="docite-faq__question-text">{item.question}</span><ChevronDown className={`docite-faq__chevron ${isOpen ? "is-open" : ""}`} size={22} aria-hidden="true" /></button><div id={answerId} className={`docite-faq__answer-grid ${isOpen ? "is-open" : ""}`} aria-hidden={!isOpen}><div className="docite-faq__answer"><p>{item.answer}</p></div></div></article>; })}</div></div></section>;
}
