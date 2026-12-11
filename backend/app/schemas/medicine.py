from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from ..services.medicine_schedule import ClockTime


class DoseLogRequest(BaseModel):
    prescription_id: str = Field(min_length=1, max_length=64, pattern=r"\S")
    label: str = Field(min_length=1, max_length=160, pattern=r"\S")
    slot: Literal["morning", "noon", "evening", "night", "daily", "as_needed", "other"]
    status: Literal["taken", "missed", "skipped"]
    day: date | None = None


class SupplyUpdateRequest(BaseModel):
    prescription_id: str = Field(min_length=1, max_length=64, pattern=r"\S")
    label: str = Field(min_length=1, max_length=160, pattern=r"\S")
    remaining_units: int = Field(ge=0, le=10000)
    refill_threshold: int = Field(default=5, ge=0, le=1000)
    unit_label: str = Field(default="doses", min_length=1, max_length=40, pattern=r"\S")


class SnoozeDose(BaseModel):
    on: date
    at: ClockTime
