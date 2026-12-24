"""User-private tenant-scoped chat endpoints."""

import logging
import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession, TenantId
from app.models.chat_session import DEFAULT_TITLE, ChatSession
from app.models.message import Message
from app.repositories.documents import list_ready_document_ids, lock_existing_document_ids

router = APIRouter()
logger = logging.getLogger(__name__)


def _session_payload(item: ChatSession) -> dict[str, object]:
    return {
        "id": str(item.id),
        "title": item.title,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def _message_payload(item: Message) -> dict[str, object]:
    return {
        "id": str(item.id),
        "role": item.role,
        "content": item.content,
        "sources": item.sources,
        "created_at": item.created_at,
    }


async def _get_owned_session(
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
    session: DbSession,
) -> ChatSession:
    item = await session.scalar(
        select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
            ChatSession.tenant_id == tenant_id,
        )
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc trò chuyện.")
    return item


@router.get("/sessions")
async def list_sessions(
    current_user: CurrentUser, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    user_id = uuid.UUID(str(current_user["sub"]))
    items = await session.scalars(
        select(ChatSession)
        .where(ChatSession.user_id == user_id, ChatSession.tenant_id == tenant_id)
        .order_by(ChatSession.updated_at.desc())
    )
    return {"items": [_session_payload(item) for item in items]}


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
async def create_session(
    current_user: CurrentUser, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    item = ChatSession(
        tenant_id=tenant_id,
        user_id=uuid.UUID(str(current_user["sub"])),
    )
    session.add(item)
    await session.commit()
    return _session_payload(item)


@router.patch("/sessions/{session_id}")
async def rename_session(
    session_id: uuid.UUID,
    data: dict[str, object],
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    chat_session = await _get_owned_session(
        session_id, uuid.UUID(str(current_user["sub"])), tenant_id, session
    )
    title = str(data.get("title", "")).strip()
    if not title or len(title) > 200:
        raise HTTPException(status_code=422, detail="Tên cuộc trò chuyện không hợp lệ.")
    chat_session.title = title
    chat_session.title_manually_set = True
    await session.commit()
    await session.refresh(chat_session)  # the database sets updated_at
    return _session_payload(chat_session)


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    session_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> None:
    chat_session = await _get_owned_session(
        session_id, uuid.UUID(str(current_user["sub"])), tenant_id, session
    )
    await session.delete(chat_session)
    await session.commit()


@router.get("/sessions/{session_id}/messages")
async def list_messages(
    session_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    chat_session = await _get_owned_session(
        session_id, uuid.UUID(str(current_user["sub"])), tenant_id, session
    )
    items = await session.scalars(
        select(Message)
        .where(Message.session_id == chat_session.id, Message.tenant_id == tenant_id)
        .order_by(Message.created_at)
    )
    return {"items": [_message_payload(item) for item in items]}


@router.post("/sessions/{session_id}/messages")
async def send_message(
    session_id: uuid.UUID,
    data: dict[str, object],
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    chat_session = await _get_owned_session(
        session_id, uuid.UUID(str(current_user["sub"])), tenant_id, session
    )
    content = str(data.get("content", "")).strip()
    if not content or len(content) > 2000:
        raise HTTPException(status_code=422, detail="Nội dung câu hỏi không hợp lệ.")
    user_message = Message(
        tenant_id=tenant_id,
        session_id=chat_session.id,
        role="user",
        content=content,
    )
    session.add(user_message)
    await session.flush()

    from docite_ai.pipeline import answer_question

    document_ids = await list_ready_document_ids(session, tenant_id)
    try:
        answer = await answer_question(content, str(tenant_id), document_ids)
    except Exception as exc:
        # Groq/Chroma outages become a clear retryable error instead of a bare 500.
        logger.exception("Answer generation failed for session %s", chat_session.id)
        raise HTTPException(
            status_code=503, detail="Hệ thống trả lời đang bận, vui lòng thử lại sau."
        ) from exc
    # A document deleted during the LLM call has already been redacted from the saved messages, so
    # its text must not be saved now. A delete that starts later waits, then redacts this message.
    existing = await lock_existing_document_ids(
        session, tenant_id, [citation.document_id for citation in answer.citations]
    )
    citations = [
        {
            "document_id": citation.document_id,
            "filename": citation.filename,
            "page_number": citation.page_number,
            "excerpt": citation.excerpt,
            "chunk_index": citation.chunk_index,
            "section_path": citation.section_path,
        }
        if citation.document_id in existing
        else {"deleted": True}
        for citation in answer.citations
    ]
    assistant = Message(
        tenant_id=tenant_id,
        session_id=chat_session.id,
        role="assistant",
        content=answer.text,
        sources=citations,
    )
    session.add(assistant)
    # The owner may have renamed the chat while the answer was being written.
    await session.refresh(chat_session, ["title", "title_manually_set"])
    if not chat_session.title_manually_set and chat_session.title == DEFAULT_TITLE:
        chat_session.title = content[:200]
    chat_session.updated_at = func.now()  # the list puts the last used chat first
    await session.commit()
    return {
        "id": str(assistant.id),
        "role": "assistant",
        "content": answer.text,
        "has_source": answer.has_source,
        "citations": citations,
    }
