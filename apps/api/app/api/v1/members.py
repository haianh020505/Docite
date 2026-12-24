"""Tenant member and invitation endpoints."""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select, update

from app.api.deps import CurrentUser, DbSession, TenantId
from app.core.security import decrypt_invite_code, encrypt_invite_code
from app.models.invite import Invite
from app.models.refresh_token import RefreshToken
from app.models.user import User

router = APIRouter()


def _admin(current_user: CurrentUser) -> uuid.UUID:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=403, detail="Chỉ quản trị viên mới thực hiện được thao tác này."
        )
    return uuid.UUID(str(current_user["sub"]))


def _member(item: User) -> dict[str, object]:
    return {
        "id": str(item.id),
        "email": item.email,
        "display_name": item.display_name,
        "role": item.role,
        "is_active": item.is_active,
        "created_at": item.created_at,
    }


def _invite(item: Invite, code: str | None = None) -> dict[str, object]:
    payload: dict[str, object] = {
        "id": str(item.id),
        "role": item.role,
        "status": item.status,
        "expires_at": item.expires_at,
        "created_at": item.created_at,
        "is_reusable": item.is_reusable,
        "use_count": item.use_count,
        "code_available": bool(
            item.code_ciphertext and item.status == "active" and item.expires_at > datetime.now(UTC)
        ),
    }
    if code is not None:
        payload["code"] = code
    return payload


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


async def _lock_active_admin_ids(session: DbSession, tenant_id: uuid.UUID) -> set[uuid.UUID]:
    # Lock all active admins in id order before the target row, so concurrent demotions
    # serialize (no deadlock) and the second one sees the first one's committed change.
    rows = await session.scalars(
        select(User.id)
        .where(User.tenant_id == tenant_id, User.role == "admin", User.is_active.is_(True))
        .order_by(User.id)
        .with_for_update()
    )
    return set(rows)


@router.get("")
async def list_members(
    current_user: CurrentUser, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    _admin(current_user)
    items = await session.scalars(
        select(User).where(User.tenant_id == tenant_id).order_by(User.created_at)
    )
    return {"items": [_member(item) for item in items]}


@router.patch("/{member_id}/role")
async def change_role(
    member_id: uuid.UUID,
    data: dict[str, object],
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    _admin(current_user)
    role = str(data.get("role", ""))
    if role not in {"admin", "member"}:
        raise HTTPException(status_code=422, detail="Vai trò không hợp lệ.")
    admin_ids = await _lock_active_admin_ids(session, tenant_id)
    item = await session.scalar(
        select(User).where(User.id == member_id, User.tenant_id == tenant_id).with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy thành viên.")
    if item.role == "admin" and role == "member" and item.is_active and not admin_ids - {item.id}:
        raise HTTPException(
            status_code=409, detail="Tổ chức phải còn ít nhất một quản trị viên đang hoạt động."
        )
    item.role = role
    await session.commit()
    return _member(item)


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_member(
    member_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> None:
    _admin(current_user)
    admin_ids = await _lock_active_admin_ids(session, tenant_id)
    item = await session.scalar(
        select(User).where(User.id == member_id, User.tenant_id == tenant_id).with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy thành viên.")
    if item.is_active and item.role == "admin" and not admin_ids - {item.id}:
        raise HTTPException(
            status_code=409, detail="Tổ chức phải còn ít nhất một quản trị viên đang hoạt động."
        )
    item.is_active = False
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == item.id)
        .values(revoked_at=datetime.now(UTC))
    )
    await session.commit()


@router.post("/{member_id}/reactivate")
async def reactivate_member(
    member_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    _admin(current_user)
    item = await session.scalar(
        select(User).where(User.id == member_id, User.tenant_id == tenant_id)
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy thành viên.")
    item.is_active = True
    await session.commit()
    return _member(item)


@router.post("/invites", status_code=status.HTTP_201_CREATED)
async def create_invite(
    data: dict[str, object],
    response: Response,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    creator = _admin(current_user)
    role = str(data.get("role", "member"))
    if role not in {"admin", "member"}:
        raise HTTPException(status_code=422, detail="Vai trò không hợp lệ.")
    code = secrets.token_urlsafe(18)
    try:
        ciphertext = encrypt_invite_code(code)
    except ValueError as exc:
        raise HTTPException(
            status_code=503, detail="Chưa thể tạo mã mời. Vui lòng liên hệ quản trị hệ thống."
        ) from exc
    item = Invite(
        tenant_id=tenant_id,
        created_by=creator,
        code_hash=_hash(code),
        code_ciphertext=ciphertext,
        is_reusable=role == "member",
        role=role,
        expires_at=datetime.now(UTC) + timedelta(days=7),
    )
    session.add(item)
    await session.commit()
    response.headers["Cache-Control"] = "no-store"
    return _invite(item, code)


@router.get("/invites")
async def list_invites(
    current_user: CurrentUser, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    _admin(current_user)
    # Conditional UPDATE avoids overwriting a concurrent claim/revocation with stale ORM state.
    await session.execute(
        update(Invite)
        .where(
            Invite.tenant_id == tenant_id,
            Invite.status == "active",
            Invite.expires_at <= datetime.now(UTC),
        )
        .values(status="expired", code_ciphertext=None)
    )
    items = await session.scalars(
        select(Invite).where(Invite.tenant_id == tenant_id).order_by(Invite.created_at.desc())
    )
    result = [_invite(item) for item in items]
    await session.commit()
    return {"items": result}


@router.get("/invites/{invite_id}/code")
async def reveal_invite_code(
    invite_id: uuid.UUID,
    response: Response,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, str]:
    _admin(current_user)
    item = await session.scalar(
        select(Invite)
        .where(
            Invite.id == invite_id,
            Invite.tenant_id == tenant_id,
        )
        .with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy mã mời.")
    if item.status != "active" or item.expires_at <= datetime.now(UTC):
        raise HTTPException(status_code=410, detail="Mã mời không còn hoạt động.")
    if item.code_ciphertext is None:
        raise HTTPException(
            status_code=409, detail="Mã cũ không thể xem lại. Hãy thu hồi và tạo mã mới."
        )
    try:
        code = decrypt_invite_code(item.code_ciphertext)
    except ValueError as exc:
        raise HTTPException(
            status_code=503,
            detail="Không thể xem mã mời lúc này. Vui lòng liên hệ quản trị hệ thống.",
        ) from exc
    response.headers["Cache-Control"] = "no-store"
    return {"code": code}


@router.delete("/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invite(
    invite_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> None:
    _admin(current_user)
    item = await session.scalar(
        select(Invite)
        .where(Invite.id == invite_id, Invite.tenant_id == tenant_id)
        .with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy mã mời.")
    if item.status == "active":
        now = datetime.now(UTC)
        item.status = "expired" if item.expires_at <= now else "revoked"
        if item.status == "revoked":
            item.revoked_at = now
        item.code_ciphertext = None
        await session.commit()
