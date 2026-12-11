from pydantic import BaseModel, Field
from typing import Literal

from ..services.medicine_schedule import ClockTime


class DailyRoutine(BaseModel):
    breakfast: ClockTime = "08:00"
    lunch: ClockTime = "13:30"
    snack: ClockTime = "18:00"
    dinner: ClockTime = "21:00"
    reminders: bool = False


class AccountPreferences(BaseModel):
    care_mode: Literal["self", "family", "both"] = "family"
    routine: DailyRoutine = Field(default_factory=DailyRoutine)


class FirebaseSession(BaseModel):
    id_token: str = Field(min_length=1, max_length=8192)
    name: str = Field(default="", max_length=120)
    preferences: AccountPreferences = Field(default_factory=AccountPreferences)
    previous_password: str = Field(default="", max_length=256)
