from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    DHAKA_TZ = ZoneInfo("Asia/Dhaka")
except ZoneInfoNotFoundError:
    DHAKA_TZ = timezone(timedelta(hours=6), name="Asia/Dhaka")

SLOT_WINDOWS: dict[str, tuple[int, int]] = {
    "morning": (8, 0),
    "noon": (13, 0),
    "evening": (18, 0),
    "night": (21, 0),
    "daily": (9, 0),
}


def dhaka_now(now: datetime | None = None) -> datetime:
    current = now or datetime.now(DHAKA_TZ)
    if current.tzinfo is None:
        return current.replace(tzinfo=DHAKA_TZ)
    return current.astimezone(DHAKA_TZ)


def dhaka_today(now: datetime | None = None) -> str:
    return dhaka_now(now).date().isoformat()


def format_slot_time(slot: str) -> str | None:
    window = SLOT_WINDOWS.get(slot)
    if not window:
        return None
    hour, minute = window
    return f"{hour:02d}:{minute:02d}"


def slot_reminder_state(
    slot: str,
    now: datetime | None = None,
    dose_status: str = "pending",
) -> dict[str, str | None]:
    """Compute reminder state for a slot at the given Asia/Dhaka time."""
    scheduled_time = format_slot_time(slot)
    if dose_status != "pending":
        return {"state": "completed", "scheduled_time": scheduled_time}
    if slot not in SLOT_WINDOWS:
        return {"state": "unscheduled", "scheduled_time": None}

    current = dhaka_now(now)
    hour, minute = SLOT_WINDOWS[slot]
    target = current.replace(hour=hour, minute=minute, second=0, microsecond=0)
    due_start = target - timedelta(minutes=30)
    due_end = target + timedelta(minutes=90)

    if current < due_start:
        state = "upcoming"
    elif current <= due_end:
        state = "due_now"
    else:
        state = "overdue"
    return {"state": state, "scheduled_time": scheduled_time}
