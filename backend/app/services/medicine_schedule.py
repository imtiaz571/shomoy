import hashlib
import json
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, StringConstraints, model_validator


try:
    DHAKA = ZoneInfo("Asia/Dhaka")
except ZoneInfoNotFoundError:
    DHAKA = timezone(timedelta(hours=6), "Asia/Dhaka")
ClockTime = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]


class Supply(BaseModel):
    doses_on_hand: int | None = Field(default=None, ge=0, le=10000)
    refill_at: int = Field(default=3, ge=0, le=10000)


class ScheduleForm(Supply):
    report_id: str
    line_index: int = Field(ge=0, lt=100)
    source_version: str = Field(pattern=r"^[a-f0-9]{64}$")
    times: list[ClockTime] = Field(min_length=1, max_length=8)
    starts_on: date
    ends_on: date
    verified_times: Literal[True]

    @model_validator(mode="after")
    def check_period_and_times(self):
        if len(set(self.times)) != len(self.times):
            raise ValueError("Use a different time for each dose.")
        if not timedelta(0) <= self.ends_on - self.starts_on <= timedelta(days=365):
            raise ValueError("Choose an end date on or after the start date, within one year.")
        return self


class DoseLog(BaseModel):
    on: date
    at: ClockTime
    status: Literal["taken", "missed", "skipped"]


def source_version(review: dict, line_index: int, revision: int = 0) -> str:
    line = review["lines"][line_index]
    payload = [revision, review["recorded_on"], *(line.get(key, "") for key in ("label", "value", "detail", "meal_instruction"))]
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()


def clock_now() -> datetime:
    return datetime.now(DHAKA)


def slots(plan: dict, day: date, now: datetime) -> list[dict]:
    key = day.isoformat()
    if not plan["starts_on"] <= key <= plan["ends_on"]:
        return []
    stopped_at = datetime.fromisoformat(plan["stopped_at"]) if "stopped_at" in plan else None
    events = []
    for slot in plan["times"]:
        scheduled = datetime.fromisoformat(f"{key}T{slot}").replace(tzinfo=DHAKA)
        if stopped_at and scheduled >= stopped_at:
            continue
        status = plan.get("dose_log", {}).get(key, {}).get(slot)
        events.append({"at": slot, "status": status or ("due" if scheduled <= now else "upcoming")})
    return events


def adherence(plans: list[dict], now: datetime) -> dict:
    counts = {"taken": 0, "missed": 0, "skipped": 0, "unlogged": 0}
    for offset in range(7):
        day = now.date() - timedelta(days=offset)
        for plan in plans:
            for dose in slots(plan, day, now):
                status = dose["status"]
                if status != "upcoming":
                    counts["unlogged" if status == "due" else status] += 1
    return {**counts, "due": sum(counts.values())}


def recorded_taken(plan: dict) -> int:
    return sum(status == "taken" for day in plan.get("dose_log", {}).values() for status in day.values())


def doses_remaining(plan: dict) -> int | None:
    total = plan.get("supply_total")
    return None if total is None else max(0, total - recorded_taken(plan))
