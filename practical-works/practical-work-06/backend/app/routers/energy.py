"""Профиль энергии (FR-3/FR-4) и предложения по расписанию."""
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db, get_today
from ..schemas import EnergyProfileOut, EnergyScheduleOut
from ..services import energy as energy_service

router = APIRouter(prefix="/energy", tags=["energy"])


@router.get("/profile", response_model=EnergyProfileOut)
def profile(days: int = 30, db: Session = Depends(get_db),
            today: date_type = Depends(get_today)):
    """Профиль энергии по завершённым задачам за последние days дней."""
    if days < 1 or days > 365:
        raise HTTPException(status_code=422, detail="days должен быть от 1 до 365")
    return energy_service.profile(db, days=days, today=today)


@router.get("/schedule", response_model=EnergyScheduleOut)
def schedule(date: str | None = None, db: Session = Depends(get_db),
             today: date_type = Depends(get_today)):
    """Предлагаемое расписание на дату (по умолчанию — сегодня)."""
    try:
        schedule_date = date_type.fromisoformat(date) if date else today
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Некорректная дата: {date}")
    return energy_service.build_schedule(db, schedule_date)
