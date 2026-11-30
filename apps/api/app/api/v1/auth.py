"""Authentication and session endpoints."""

import hashlib
import secrets
import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Cookie, HTTPException, Response, status
from sqlalchemy import case, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, DbSession
from app.core.config import settings
from app.core.email import send_password_reset_email
from app.core.security import create_access_token, hash_password, verify_password
from app.models.invite import Invite
from app.models.organization import Tenant
from app.models.password_reset_token import PasswordResetToken
from app.models.refresh_token import RefreshToken
from app.models.user import User

router = APIRouter()
_REFRESH_COOKIE = "docite_refresh"
_INVALID_CREDENTIALS = "Email hoặc mật khẩu không đúng."


def _hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _access_token(user: User) -> str:
    return create_access_token(subject=str(user.id), tenant_id=str(user.tenant_id), role=user.role)


async def _issue_refresh(session: AsyncSession, user: User) -> str:
    raw = secrets.token_urlsafe(48)
    session.add(
        RefreshToken(
            user_id=user.id,
            token_hash=_hash_refresh_token(raw),
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
        )
    )
    await session.flush()
    return raw


def _cookie_secure() -> bool:
    return settings.app_env.lower() in {"production", "prod"}


def _set_refresh_cookie(response: Response, raw: str) -> None:
    response.set_cookie(
        _REFRESH_COOKIE,
        raw,
        httponly=True,
        secure=_cookie_secure(),
        samesite="lax",
        max_age=settings.refresh_token_days * 86400,
        path="/v1/auth",
    )


def _user_payload(user: User, tenant: Tenant) -> dict[str, object]:
    return {
        "id": str(user.id),
        "email": user.email,
        "role": user.role,
        "display_name": user.display_name,
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }


async def _authenticated_user(
    current_user: CurrentUser, session: AsyncSession
) -> tuple[User, Tenant]:
    try:
        user_id = uuid.UUID(str(current_user["sub"]))
        tenant_id = uuid.UUID(str(current_user["tenant_id"]))
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=401, detail="Authentication required") from exc
    user = await session.get(User, user_id)
    if user is None or not user.is_active or user.tenant_id != tenant_id:
        raise HTTPException(status_code=401, detail="Authentication required")
    tenant = await session.get(Tenant, user.tenant_id)
    if tenant is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user, tenant


def _require_fields(data: dict[str, object], *fields: str) -> None:
    if any(not str(data.get(field, "")).strip() for field in fields):
        raise HTTPException(status_code=422, detail="Dữ liệu đăng ký không hợp lệ.")


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    data: dict[str, object], response: Response, session: DbSession
) -> dict[str, object]:
    _require_fields(data, "tenant_name", "email", "password")
    email = str(data["email"]).strip().lower()
    if await session.scalar(select(User).where(User.email.ilike(email))):
        raise HTTPException(status_code=409, detail="Email đã được sử dụng.")
    tenant = Tenant(name=str(data["tenant_name"]).strip())
    session.add(tenant)
    await session.flush()
    user = User(
        tenant_id=tenant.id,
        email=email,
        hashed_password=hash_password(str(data["password"])),
        role="admin",
    )
    session.add(user)
    await session.flush()
    raw = await _issue_refresh(session, user)
    await session.commit()
    _set_refresh_cookie(response, raw)
    return {
        "access_token": _access_token(user),
        "user": {
            "id": str(user.id),
            "email": user.email,
            "role": user.role,
            "display_name": user.display_name,
        },
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }


@router.post("/register-with-invite", status_code=status.HTTP_201_CREATED)
async def register_with_invite(
    data: dict[str, object], response: Response, session: DbSession
) -> dict[str, object]:
    _require_fields(data, "invite_code", "email", "password")
    email = str(data["email"]).strip().lower()
    if await session.scalar(select(User).where(User.email.ilike(email))):
        raise HTTPException(status_code=409, detail="Email đã được sử dụng.")

    invite = await session.scalar(
        update(Invite)
        .where(
            Invite.code_hash == _hash_refresh_token(str(data["invite_code"]).strip()),
            Invite.status == "active",
            Invite.expires_at > datetime.now(UTC),
        )
        .values(
            status=case((Invite.is_reusable, "active"), else_="used"),
            use_count=Invite.use_count + 1,
            used_at=datetime.now(UTC),
            code_ciphertext=case((Invite.is_reusable, Invite.code_ciphertext), else_=None),
        )
        .returning(Invite)
    )
    if invite is None:
        raise HTTPException(status_code=400, detail="Mã mời không hợp lệ hoặc đã hết hạn.")

    user = User(
        tenant_id=invite.tenant_id,
        email=email,
        hashed_password=hash_password(str(data["password"])),
        role=invite.role,
    )
    session.add(user)
    try:
        await session.flush()
    except IntegrityError:
        # Concurrent signups with the same email must also roll back the invite claim/count.
        await session.rollback()
        if await session.scalar(select(User).where(User.email.ilike(email))):
            raise HTTPException(status_code=409, detail="Email đã được sử dụng.") from None
        raise
    tenant = await session.get(Tenant, invite.tenant_id)
    raw = await _issue_refresh(session, user)
    await session.commit()
    _set_refresh_cookie(response, raw)
    return {
        "access_token": _access_token(user),
        "user": {
            "id": str(user.id),
            "email": user.email,
            "role": user.role,
            "display_name": user.display_name,
        },
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }


@router.post("/forgot-password")
async def forgot_password(data: dict[str, object], session: DbSession) -> dict[str, str]:
    _require_fields(data, "email")
    email = str(data["email"]).strip().lower()
    user = await session.scalar(
        select(User).where(User.email.ilike(email), User.is_active.is_(True))
    )
    if user is not None:
        now = datetime.now(UTC)
        latest = await session.scalar(
            select(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id)
            .order_by(PasswordResetToken.created_at.desc())
        )
        if latest is None or latest.created_at < now - timedelta(
            seconds=settings.password_reset_resend_cooldown_seconds
        ):
            await session.execute(
                update(PasswordResetToken)
                .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
                .values(used_at=now)
            )
            otp = (
                "123456"
                if settings.app_env.lower() == "development"
                else f"{secrets.randbelow(1_000_000):06d}"
            )
            session.add(
                PasswordResetToken(
                    user_id=user.id,
                    otp_hash=_hash_refresh_token(otp),
                    expires_at=now + timedelta(minutes=settings.password_reset_otp_minutes),
                )
            )
            await session.commit()
            with suppress(RuntimeError):
                send_password_reset_email(user.email, otp)
    return {"message": "Nếu email tồn tại, mã xác nhận sẽ được gửi."}


@router.post("/forgot-password/verify")
async def verify_forgot_password(data: dict[str, object], session: DbSession) -> dict[str, str]:
    _require_fields(data, "email", "otp")
    email = str(data["email"]).strip().lower()
    otp = str(data["otp"]).strip()
    now = datetime.now(UTC)
    token = await session.scalar(
        select(PasswordResetToken)
        .join(User, User.id == PasswordResetToken.user_id)
        .where(
            User.email.ilike(email),
            User.is_active.is_(True),
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
        .with_for_update()
    )
    invalid_message = "Mã xác nhận không hợp lệ hoặc đã hết hạn."
    if (
        token is None
        or token.expires_at <= now
        or token.failed_attempts >= settings.password_reset_max_attempts
    ):
        raise HTTPException(status_code=400, detail=invalid_message)
    if not secrets.compare_digest(token.otp_hash, _hash_refresh_token(otp)):
        token.failed_attempts += 1
        if token.failed_attempts >= settings.password_reset_max_attempts:
            token.used_at = now
        await session.commit()
        raise HTTPException(status_code=400, detail=invalid_message)

    proof = secrets.token_urlsafe(48)
    token.used_at = now
    token.recovery_proof_hash = _hash_refresh_token(proof)
    token.recovery_proof_expires_at = now + timedelta(minutes=settings.password_reset_otp_minutes)
    await session.commit()
    return {"recovery_proof": proof}


@router.post("/reset-password")
async def reset_password(data: dict[str, object], session: DbSession) -> dict[str, str]:
    _require_fields(data, "recovery_proof", "password")
    proof = str(data["recovery_proof"])
    token = await session.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.recovery_proof_hash == _hash_refresh_token(proof),
            PasswordResetToken.recovery_proof_used_at.is_(None),
        )
        .with_for_update()
    )
    now = datetime.now(UTC)
    if (
        token is None
        or token.recovery_proof_expires_at is None
        or token.recovery_proof_expires_at <= now
    ):
        raise HTTPException(status_code=400, detail="Phiên khôi phục không hợp lệ hoặc đã hết hạn.")
    user = await session.get(User, token.user_id, with_for_update=True)
    if user is None or not user.is_active:
        raise HTTPException(status_code=400, detail="Phiên khôi phục không hợp lệ hoặc đã hết hạn.")
    user.hashed_password = hash_password(str(data["password"]))
    token.recovery_proof_used_at = now
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await session.commit()
    return {"message": "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại."}


@router.patch("/profile")
async def update_profile(
    data: dict[str, object], current_user: CurrentUser, session: DbSession
) -> dict[str, object]:
    user, tenant = await _authenticated_user(current_user, session)
    if "display_name" not in data:
        raise HTTPException(status_code=422, detail="Tên hiển thị không hợp lệ.")
    display_name = data["display_name"]
    if display_name is not None:
        if not isinstance(display_name, str) or not display_name.strip():
            raise HTTPException(status_code=422, detail="Tên hiển thị không được để trống.")
        display_name = display_name.strip()
        if len(display_name) > 100:
            raise HTTPException(status_code=422, detail="Tên hiển thị tối đa 100 ký tự.")
    user.display_name = display_name
    await session.commit()
    return {
        "user": _user_payload(user, tenant),
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }


@router.post("/change-password")
async def change_password(
    data: dict[str, object], current_user: CurrentUser, session: DbSession
) -> dict[str, str]:
    user, _ = await _authenticated_user(current_user, session)
    _require_fields(data, "current_password", "new_password", "confirm_password")
    current_password = str(data["current_password"])
    new_password = str(data["new_password"])
    if not verify_password(current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không đúng.")
    if new_password != str(data["confirm_password"]):
        raise HTTPException(status_code=422, detail="Mật khẩu mới và xác nhận không khớp.")
    now = datetime.now(UTC)
    await session.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=now)
    )
    otp = (
        "123456"
        if settings.app_env.lower() == "development"
        else f"{secrets.randbelow(1_000_000):06d}"
    )
    session.add(
        PasswordResetToken(
            user_id=user.id,
            otp_hash=_hash_refresh_token(otp),
            expires_at=now + timedelta(minutes=settings.password_reset_otp_minutes),
        )
    )
    await session.commit()
    with suppress(RuntimeError):
        send_password_reset_email(user.email, otp)
    return {"message": "Mã xác nhận đã được gửi đến email của bạn."}


@router.post("/change-password/verify")
async def verify_change_password(
    data: dict[str, object], current_user: CurrentUser, session: DbSession
) -> dict[str, str]:
    user, _ = await _authenticated_user(current_user, session)
    _require_fields(data, "otp")
    otp = str(data["otp"]).strip()
    now = datetime.now(UTC)
    token = await session.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
        .with_for_update()
    )
    invalid_message = "Mã xác nhận không hợp lệ hoặc đã hết hạn."
    if (
        token is None
        or token.expires_at <= now
        or token.failed_attempts >= settings.password_reset_max_attempts
    ):
        raise HTTPException(status_code=400, detail=invalid_message)
    if not secrets.compare_digest(token.otp_hash, _hash_refresh_token(otp)):
        token.failed_attempts += 1
        if token.failed_attempts >= settings.password_reset_max_attempts:
            token.used_at = now
        await session.commit()
        raise HTTPException(status_code=400, detail=invalid_message)

    proof = secrets.token_urlsafe(48)
    token.used_at = now
    token.recovery_proof_hash = _hash_refresh_token(proof)
    token.recovery_proof_expires_at = now + timedelta(minutes=settings.password_reset_otp_minutes)
    await session.commit()
    return {"recovery_proof": proof}


@router.post("/change-password/complete")
async def complete_change_password(
    data: dict[str, object], current_user: CurrentUser, session: DbSession
) -> dict[str, str]:
    user, _ = await _authenticated_user(current_user, session)
    _require_fields(data, "recovery_proof", "new_password")
    proof = str(data["recovery_proof"])
    token = await session.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.recovery_proof_hash == _hash_refresh_token(proof),
            PasswordResetToken.recovery_proof_used_at.is_(None),
        )
        .with_for_update()
    )
    now = datetime.now(UTC)
    if (
        token is None
        or token.recovery_proof_expires_at is None
        or token.recovery_proof_expires_at <= now
    ):
        raise HTTPException(status_code=400, detail="Phiên xác nhận không hợp lệ hoặc đã hết hạn.")
    user.hashed_password = hash_password(str(data["new_password"]))
    token.recovery_proof_used_at = now
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await session.commit()
    return {"message": "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại."}


@router.post("/login")
async def login(
    data: dict[str, object], response: Response, session: DbSession
) -> dict[str, object]:
    _require_fields(data, "email", "password")
    user = await session.scalar(
        select(User).where(User.email.ilike(str(data["email"]).strip().lower()))
    )
    if (
        user is None
        or not user.is_active
        or not verify_password(str(data["password"]), user.hashed_password)
    ):
        raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS)
    tenant = await session.get(Tenant, user.tenant_id)
    raw = await _issue_refresh(session, user)
    await session.commit()
    _set_refresh_cookie(response, raw)
    return {
        "access_token": _access_token(user),
        "user": _user_payload(user, tenant),
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }


@router.post("/refresh")
async def refresh(
    response: Response,
    session: DbSession,
    refresh_cookie: str | None = Cookie(default=None, alias=_REFRESH_COOKIE),
) -> dict[str, str]:
    if not refresh_cookie:
        raise HTTPException(status_code=401, detail="Authentication required")
    token = await session.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == _hash_refresh_token(refresh_cookie))
        .with_for_update()
    )
    now = datetime.now(UTC)
    if token is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    user = await session.get(User, token.user_id)
    if token.used_at is not None or token.revoked_at is not None:
        await session.execute(
            update(RefreshToken).where(RefreshToken.user_id == token.user_id).values(revoked_at=now)
        )
        await session.commit()
        raise HTTPException(status_code=401, detail="Authentication required")
    if token.expires_at <= now or user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Authentication required")
    replacement = await _issue_refresh(session, user)
    replacement_row = await session.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == _hash_refresh_token(replacement))
    )
    token.used_at = now
    token.replaced_by_id = replacement_row.id
    await session.commit()
    _set_refresh_cookie(response, replacement)
    return {"access_token": _access_token(user)}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    session: DbSession,
    refresh_cookie: str | None = Cookie(default=None, alias=_REFRESH_COOKIE),
) -> Response:
    if refresh_cookie:
        token = await session.scalar(
            select(RefreshToken).where(
                RefreshToken.token_hash == _hash_refresh_token(refresh_cookie)
            )
        )
        if token:
            token.revoked_at = datetime.now(UTC)
            await session.commit()
    response.delete_cookie(
        _REFRESH_COOKIE,
        path="/v1/auth",
        httponly=True,
        secure=_cookie_secure(),
        samesite="lax",
    )
    response.delete_cookie(
        _REFRESH_COOKIE,
        path="/",
        httponly=True,
        secure=_cookie_secure(),
        samesite="lax",
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me")
async def me(current_user: CurrentUser, session: DbSession) -> dict[str, object]:
    user = await session.get(User, uuid.UUID(str(current_user["sub"])))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Authentication required")
    tenant = await session.get(Tenant, user.tenant_id)
    return {
        "user": {
            "id": str(user.id),
            "email": user.email,
            "role": user.role,
            "display_name": user.display_name,
        },
        "tenant": {"id": str(tenant.id), "name": tenant.name},
    }
