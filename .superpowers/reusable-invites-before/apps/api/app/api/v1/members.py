"""Tenant member and invitation endpoints."""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select, update

from app.api.deps import CurrentUser, DbSession, TenantId
from app.models.invite import Invite
from app.models.refresh_token import RefreshToken
from app.models.user import User

router = APIRouter()


def _admin(current_user: CurrentUser) -> uuid.UUID:
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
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
    }
    if code is not None:
        payload["code"] = code
    return payload


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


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
    item = await session.scalar(
        select(User).where(User.id == member_id, User.tenant_id == tenant_id).with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Member not found")
    if item.role == "admin" and role == "member" and item.is_active:
        admins = await session.scalar(
            select(User.id)
            .where(
                User.tenant_id == tenant_id,
                User.role == "admin",
                User.is_active.is_(True),
                User.id != item.id,
            )
            .limit(1)
        )
        if admins is None:
            raise HTTPException(status_code=409, detail="Tenant must keep an active admin")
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
    item = await session.scalar(
        select(User).where(User.id == member_id, User.tenant_id == tenant_id).with_for_update()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Member not found")
    if item.is_active and item.role == "admin":
        other_admin = await session.scalar(
            select(User.id)
            .where(
                User.tenant_id == tenant_id,
                User.role == "admin",
                User.is_active.is_(True),
                User.id != item.id,
            )
            .limit(1)
        )
        if other_admin is None:
            raise HTTPException(status_code=409, detail="Tenant must keep an active admin")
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
        raise HTTPException(status_code=404, detail="Member not found")
    item.is_active = True
    await session.commit()
    return _member(item)


@router.post("/invites", status_code=status.HTTP_201_CREATED)
async def create_invite(
    data: dict[str, object],
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    creator = _admin(current_user)
    role = str(data.get("role", "member"))
    if role not in {"admin", "member"}:
        raise HTTPException(status_code=422, detail="Vai trò không hợp lệ.")
    code = secrets.token_urlsafe(18)
    item = Invite(
        tenant_id=tenant_id,
        created_by=creator,
        code_hash=_hash(code),
        role=role,
        expires_at=datetime.now(UTC) + timedelta(days=7),
    )
    session.add(item)
    await session.commit()
    return _invite(item, code)


@router.get("/invites")
async def list_invites(
    current_user: CurrentUser, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    _admin(current_user)
    items = await session.scalars(
        select(Invite).where(Invite.tenant_id == tenant_id).order_by(Invite.created_at.desc())
    )
    now = datetime.now(UTC)
    result = []
    for item in items:
        if item.status == "active" and item.expires_at <= now:
            item.status = "expired"
        result.append(_invite(item))
    await session.commit()
    return {"items": result}


@router.delete("/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invite(
    invite_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> None:
    _admin(current_user)
    item = await session.scalar(
        select(Invite).where(Invite.id == invite_id, Invite.tenant_id == tenant_id)
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Invite not found")
    if item.status == "active":
        item.status = "revoked"
        item.revoked_at = datetime.now(UTC)
        await session.commit()
