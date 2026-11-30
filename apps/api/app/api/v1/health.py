"""Health and readiness endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db

router = APIRouter()
DbSession = Annotated[AsyncSession, Depends(get_db)]


class HealthResponse(BaseModel):
    status: str
    version: str


class ReadinessResponse(BaseModel):
    status: str
    database: str


@router.get("", response_model=HealthResponse, summary="Health check")
async def get_health() -> HealthResponse:
    return HealthResponse(status="ok", version="0.1.0")


@router.get("/ready", response_model=ReadinessResponse, summary="Readiness check")
async def get_readiness(session: DbSession) -> ReadinessResponse:
    """Verify that the API process can reach its configured database."""
    await session.execute(text("SELECT 1"))
    return ReadinessResponse(status="ok", database="ok")
