"""Статус сервиса."""
from fastapi import APIRouter

from ..config import APP_VERSION
from ..schemas import HealthOut

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthOut)
def health():
    return {"status": "ok", "version": APP_VERSION}
