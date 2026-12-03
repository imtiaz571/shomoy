from datetime import datetime

from ..utils.time_utils import DHAKA_TZ, SLOT_WINDOWS, slot_reminder_state

REMINDER_PRIORITY = {"overdue": 0, "due_now": 1, "upcoming": 2}

STATE_LABELS = {
    "overdue": {"bn": "সময় পেরিয়ে গেছে", "en": "Overdue"},
    "due_now": {"bn": "এখন খাওয়ার সময়", "en": "Due now"},
    "upcoming": {"bn": "পরবর্তী ডোজ", "en": "Upcoming"},
}


def build_reminders(schedule: list[dict], now: datetime | None = None) -> list[dict]:
    """Annotate schedule items with Asia/Dhaka reminder state and return active reminders."""
    reminders: list[dict] = []
    for group in schedule:
        slot = group["slot"]
        slot_title = group["title"]
        for item in group["items"]:
            dose_status = item.get("dose_status", "pending")
            timing = slot_reminder_state(slot, now=now, dose_status=dose_status)
            item["reminder_state"] = timing["state"]
            item["scheduled_time"] = timing["scheduled_time"]

            if timing["state"] not in REMINDER_PRIORITY:
                continue

            state_text = STATE_LABELS[timing["state"]]
            reminders.append({
                "prescription_id": item["prescription_id"],
                "label": item["label"],
                "value": item["value"],
                "slot": slot,
                "slot_title": slot_title,
                "scheduled_time": timing["scheduled_time"],
                "state": timing["state"],
                "state_label": state_text,
                "meal_instruction": item.get("meal_instruction"),
                "message": {
                    "en": f"{state_text['en']} ({timing['scheduled_time']}): {item['label']} ({item['value']})",
                    "bn": f"{state_text['bn']} ({timing['scheduled_time']}): {item['label']} ({item['value']})",
                },
            })

    reminders.sort(key=lambda item: (REMINDER_PRIORITY[item["state"]], item["scheduled_time"] or ""))
    return reminders


def build_refill_alerts(
    supplies: list[dict],
    confirmed_keys: set[tuple[str, str]],
) -> list[dict]:
    """Generate refill alerts strictly for confirmed prescription medicines."""
    alerts: list[dict] = []
    for supply in supplies:
        key = (str(supply.get("prescription_id", "")), str(supply.get("medicine_key", "")))
        if key not in confirmed_keys:
            continue
        remaining = int(supply.get("remaining_units", 0))
        threshold = int(supply.get("refill_threshold", 5))
        if remaining > threshold:
            continue

        label = supply.get("label", "Medicine")
        unit_label = supply.get("unit_label", "doses")
        severity = "empty" if remaining == 0 else "low"
        if severity == "empty":
            msg_en = f"{label}: out of stock (0 {unit_label} left). Refill needed."
            msg_bn = f"{label}: মজুত শেষ (০ {unit_label} বাকি)। দ্রুত রিফিল প্রয়োজন।"
        else:
            msg_en = f"{label}: running low ({remaining} {unit_label} left, alert at {threshold})."
            msg_bn = f"{label}: মজুত কমে গেছে ({remaining} {unit_label} বাকি, সীমা {threshold})।"

        alerts.append({
            "prescription_id": key[0],
            "label": label,
            "remaining_units": remaining,
            "refill_threshold": threshold,
            "unit_label": unit_label,
            "severity": severity,
            "message": {"en": msg_en, "bn": msg_bn},
        })

    alerts.sort(key=lambda item: (0 if item["severity"] == "empty" else 1, item["remaining_units"]))
    return alerts


def register_daily_reminder_jobs(scheduler, callback) -> None:
    """Register APScheduler cron jobs for daily Asia/Dhaka reminder windows."""
    for slot, (hour, minute) in SLOT_WINDOWS.items():
        scheduler.add_job(
            callback,
            trigger="cron",
            hour=hour,
            minute=minute,
            timezone=DHAKA_TZ,
            args=[slot],
            id=f"somoy-reminder-{slot}",
            replace_existing=True,
        )
