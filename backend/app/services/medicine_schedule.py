import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, StringConstraints, model_validator

from ..processing.prescription_parser import BANGLA_DIGITS
from .prescription_service import analyze_prescription_line, dose_pattern_text


try:
    DHAKA = ZoneInfo("Asia/Dhaka")
except ZoneInfoNotFoundError:
    DHAKA = timezone(timedelta(hours=6), "Asia/Dhaka")
ClockTime = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]
PERIODS = {"morning": "breakfast", "noon": "lunch", "evening": "snack", "night": "dinner"}
DEFAULT_MEALS = {"breakfast": "08:00", "lunch": "13:30", "snack": "18:00", "dinner": "21:00"}
REMINDER_LEAD_MINUTES = 30
SLOT_TEXT = {
    "morning": ("সকালের ওষুধ", "Morning medicines"),
    "noon": ("দুপুরের ওষুধ", "Lunch-time medicines"),
    "evening": ("বিকেলের ওষুধ", "Evening medicines"),
    "night": ("রাতের ওষুধ", "Night medicines"),
}
PRESCRIBED_CLOCK = re.compile(r"(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?(?![\d:])", re.IGNORECASE)
COURSE = re.compile(r"(?<![\d.\-–])(\d{1,3})\s*(days?|weeks?|দিন|সপ্তাহ)(?!\w)", re.IGNORECASE)
FIXED_INTERVAL = re.compile(r"\bevery\s+(\d{1,2})\s*hours?\b|(\d{1,2})\s*ঘণ্টা\s*পর\s*পর")


class Supply(BaseModel):
    doses_on_hand: int | None = Field(default=None, ge=0, le=10000)
    refill_at: int = Field(default=3, ge=0, le=10000)


class VerifiedDailySchedule(BaseModel):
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


class ScheduleForm(Supply, VerifiedDailySchedule):
    report_id: str
    line_index: int = Field(ge=0, lt=100)
    source_version: str = Field(pattern=r"^[a-f0-9]{64}$")
    follow_meals: bool = False


class ManualSchedule(VerifiedDailySchedule):
    submission_id: str = Field(pattern=r"^[a-f0-9-]{36}$")
    label: str = Field(min_length=1, max_length=160, pattern=r"\S")
    dosage: str = Field(min_length=1, max_length=120, pattern=r"\S")
    meal_instruction: str = Field(default="", max_length=250)


class DoseLog(BaseModel):
    on: date
    at: ClockTime
    status: Literal["taken", "missed", "skipped"]


def source_version(review: dict, line_index: int, revision: int = 0) -> str:
    line = review["lines"][line_index]
    payload = [revision, review["recorded_on"], *(line.get(key, "") for key in ("label", "value", "detail", "meal_instruction"))]
    extra = [line.get(key, "") for key in ("medicine_type", "dosage", "duration", "special_instruction")]
    if any(extra):
        payload.extend(extra)
    if review.get("confirmation_id"):
        payload.append(review["confirmation_id"])
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()


def clock_now() -> datetime:
    return datetime.now(DHAKA)


def meal_doses(basis, routine):
    doses = []
    for period, quantity in basis["quantities"].items():
        meal_at = routine.get(PERIODS[period]) or DEFAULT_MEALS[PERIODS[period]]
        hour, minute = map(int, meal_at.split(":"))
        total = hour * 60 + minute + basis["offset"]
        if not 0 <= total < 1440:
            return []
        doses.append({"at": f"{total // 60:02}:{total % 60:02}", "period": period, "quantity": quantity, "meal_at": meal_at})
    return sorted(doses, key=lambda dose: dose["at"]) if len({dose["at"] for dose in doses}) == len(doses) else []


def proposed_schedule(line, routine, start):
    analysis = analyze_prescription_line(line)
    instructions = " ".join(line.get(key, "") for key in ("detail", "meal_instruction", "special_instruction"))
    instructions = instructions.translate(BANGLA_DIGITS).casefold()
    duration_text = (line.get("duration") or line.get("detail", "")).translate(BANGLA_DIGITS)
    durations = COURSE.findall(duration_text)
    duration = 0
    if len(durations) == 1 and not re.search(r"\d\s*(?:[-–/]|or|বা)\s*\d+\s*(?:days?|weeks?|দিন|সপ্তাহ)", duration_text, re.IGNORECASE):
        count, unit = durations[0]
        duration = int(count) * (7 if unit.casefold().startswith("week") or unit == "সপ্তাহ" else 1)
    end = (start + timedelta(days=duration - 1)).isoformat() if 1 <= duration <= 366 and (date.max - start).days >= duration - 1 else ""
    result = {"doses": [], "ends_on": end, "meal_basis": None, "quantities": analysis["quantities"]}
    if re.search(r"\b(?:as needed|prn|sos|alternate days?|every other day|weekly|as directed)\b|প্রয়োজনে|প্রয়োজনে|একদিন পরপর", instructions):
        return {**result, "requires_special_schedule": True}
    clocks = []
    for hour, minute, meridiem in PRESCRIBED_CLOCK.findall(instructions):
        hour = int(hour)
        if meridiem:
            if not 1 <= hour <= 12:
                return result
            hour = hour % 12 + 12 * (meridiem == "pm")
        clocks.append(f"{hour:02}:{minute}")
    interval = FIXED_INTERVAL.search(instructions)
    if clocks:
        if interval:
            hours = int(interval[1] or interval[2])
            hour, minute = map(int, clocks[0].split(":"))
            if len(clocks) != 1 or hours not in (3, 4, 6, 8, 12, 24) or hour >= hours:
                return result
            clocks = [f"{at:02}:{minute:02}" for at in range(hour, 24, hours)]
        if not re.search(r"\b(?:between|from\s+\d|or)\b|থেকে|বা\s+\d", instructions):
            result["doses"] = [{"at": at, "period": "special", "quantity": ""} for at in sorted(set(clocks))]
        return result
    if interval:
        return result
    quantities = analysis["quantities"]
    if not quantities:
        named = [slot for slot in analysis["slots"] if slot in PERIODS]
        if not named or set(analysis["slots"]) - PERIODS.keys():
            return result
        if re.search(r"\b(?:bedtime|hs)\b|ঘুমানোর", instructions):
            return result
        quantities = {slot: "" for slot in named}
    basis = {"quantities": quantities, "offset": -REMINDER_LEAD_MINUTES}
    result["doses"] = meal_doses(basis, routine)
    if result["doses"]:
        result["meal_basis"] = basis
    result["pattern"] = dose_pattern_text(" ".join(line.get(key, "") for key in ("detail", "dosage", "value")))
    return result


def slots(plan: dict, day: date, now: datetime) -> list[dict]:
    key = day.isoformat()
    if not plan["starts_on"] <= key <= plan["ends_on"]:
        return []
    stopped_at = datetime.fromisoformat(plan["stopped_at"]) if "stopped_at" in plan else None
    events = []
    attributes = plan.get("dose_attributes", [])
    for effective, routine in sorted(plan.get("routine_history", {}).items()):
        if plan.get("meal_basis") and plan.get("routine_from", "") < effective <= key:
            attributes = meal_doses(plan["meal_basis"], routine) or attributes
    by_time = {item["at"]: item for item in attributes}
    for slot in sorted(by_time) if by_time else plan["times"]:
        scheduled = datetime.fromisoformat(f"{key}T{slot}").replace(tzinfo=DHAKA)
        if stopped_at and scheduled >= stopped_at:
            continue
        status = plan.get("dose_log", {}).get(key, {}).get(slot)
        event = {**by_time.get(slot, {}), "at": slot,
                 "status": status or ("due" if scheduled <= now else "upcoming")}
        snoozed_until = plan.get("snooze", {}).get(key, {}).get(slot)
        if event["status"] == "due" and snoozed_until:
            event["snoozed_until"] = snoozed_until
        events.append(event)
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


def daily_dose_history(plans: list[dict], end: date, now: datetime) -> list[dict]:
    history = []
    for ordinal in range(max(1, end.toordinal() - 6), end.toordinal() + 1):
        day = date.fromordinal(ordinal)
        statuses = [
            dose["status"] for plan in plans for dose in slots(plan, day, now)
            if dose["status"] != "upcoming"
        ]
        history.append({
            "date": day.isoformat(),
            "taken": statuses.count("taken"),
            "skipped": statuses.count("skipped") + statuses.count("missed"),
            "totalActive": len(statuses),
        })
    return history


def recorded_taken(plan: dict) -> int:
    return sum(status == "taken" for day in plan.get("dose_log", {}).values() for status in day.values())


def doses_remaining(plan: dict) -> int | None:
    total = plan.get("supply_total")
    return None if total is None else max(0, total - recorded_taken(plan))


def slot_reminder_text(labels: list[str], period: str | None = None) -> dict:
    bn, en = SLOT_TEXT.get(period, ("ওষুধের সময়", "Medicine time"))
    names = ", ".join(labels)
    return {"title": f"{bn} · {en}", "bn": f"আপনাকে এখন খেতে হবে: {names}", "en": f"You need to take: {names}"}
