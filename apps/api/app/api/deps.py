"""Tenant-scoped request dependencies."""

import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.db.session import get_session
from app.models.user import User

DbSession = Annotated[AsyncSession, Depends(get_session)]
_bearer = HTTPBearer(auto_error=False)
INVALID_SESSION = "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại."


async def get_db(session: DbSession) -> AsyncIterator[AsyncSession]:
    """Compatibility alias for routers that use the conventional name."""
    yield session


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail=INVALID_SESSION,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    session: DbSession,
) -> dict[str, Any]:
    """Decode the verified access JWT used as the tenant trust boundary."""
    if credentials is None:
        raise _unauthorized()
    try:
        claims = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(str(claims["sub"]))
        tenant_id = uuid.UUID(str(claims["tenant_id"]))
    except Exception as exc:
        raise _unauthorized() from exc
    # Role and active state come from the database so demotion/deactivation apply at once,
    # not when the 15-minute token expires. Columns only: keeps User out of the identity map.
    row = (
        await session.execute(
            select(User.role, User.is_active).where(User.id == user_id, User.tenant_id == tenant_id)
        )
    ).first()
    if row is None or not row.is_active:
        raise _unauthorized()
    return {**claims, "role": row.role}


CurrentUser = Annotated[dict[str, Any], Depends(get_current_user)]


async def get_tenant_id(current_user: CurrentUser) -> uuid.UUID:
    """Read the tenant only from the authenticated user context."""
    value = current_user.get("tenant_id")
    if not value:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_SESSION,
        )
    try:
        return uuid.UUID(str(value))
    except (AttributeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_SESSION,
        ) from exc


TenantId = Annotated[uuid.UUID, Depends(get_tenant_id)]
