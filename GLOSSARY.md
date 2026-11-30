# Docite

Multi-tenant document question answering: an organization uploads PDFs and asks
questions answered only from its own documents, with document/page citations.

## Documents

**Loại tài liệu** (document type, `doc_type`):
The structural kind of a document (pháp quy / slide / khác) that decides how it is cut into chunks. It describes structure, not subject matter.
_Avoid_: Chủ đề, topic, category

**Chủ đề** (topic):
What a document is about. Not used by the system today; reserved so it is not confused with Loại tài liệu.
_Avoid_: Loại tài liệu

**Văn bản pháp quy** (legal text):
A document organized into Chương / Mục / Điều / Khoản / Điểm, including laws, internal regulations and contracts.
_Avoid_: Văn bản luật (too narrow: contracts and quy chế belong here too)

**Section path**:
The chain of headings enclosing a chunk, written `Chương II › Điều 5. Tiêu đề`, used to give a chunk its context and citation.
_Avoid_: Breadcrumb, title context
