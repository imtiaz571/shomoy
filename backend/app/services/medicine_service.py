from datetime import datetime

from bson import ObjectId
from fastapi import HTTPException

from ..safety.confirmation_gate import CONFIRMED, review_status
from ..utils.time_utils import dhaka_now, dhaka_today
from .prescription_service import analyze_prescription_line, build_medicine_schedule
from .reminder_service import build_refill_alerts, build_reminders

UNSCHEDULED_SLOTS = {"as_needed", "other"}


def medicine_key(label: str) -> str:
    return " ".join(label.casefold().split())


def validate_confirmed_medicine(record: dict | None, label: str) -> tuple[dict, dict]:
    """Ensure the target medicine belongs to a confirmed prescription."""
    if not record or record.get("kind") != "prescription":
        raise HTTPException(404, "Prescription not found.")
    if review_status(record) != CONFIRMED:
        raise HTTPException(409, "Check and confirm the prescription before tracking medicines.")

    target_key = medicine_key(label)
    for line in record["review"]["lines"]:
        if medicine_key(line["label"]) == target_key:
            return record, line
    raise HTTPException(404, "Medicine not found in this confirmed prescription.")


def compute_adherence(schedule: list[dict]) -> dict:
    """Compute today's adherence from scheduled daily doses."""
    counts = {"taken": 0, "missed": 0, "skipped": 0, "pending": 0}
    for group in schedule:
        if group["slot"] in UNSCHEDULED_SLOTS:
            continue
        for item in group["items"]:
            status = item.get("dose_status", "pending")
            if status in counts:
                counts[status] += 1
            else:
                counts["pending"] += 1

    total = sum(counts.values())
    rate_percent = round((counts["taken"] / total) * 100) if total > 0 else None
    return {
        "total": total,
        "taken": counts["taken"],
        "missed": counts["missed"],
        "skipped": counts["skipped"],
        "pending": counts["pending"],
        "rate_percent": rate_percent,
    }


def build_medicine_dashboard(
    records: list[dict],
    dose_logs: list[dict],
    supplies: list[dict],
    target_date: str | None = None,
    now: datetime | None = None,
) -> dict:
    """Assemble confirmed schedule, dose statuses, reminders, adherence, and refill alerts."""
    active_date = target_date or dhaka_today(now)
    base = build_medicine_schedule(records)
    schedule = base["schedule"]
    prescriptions = base["prescriptions"]

    log_lookup = {
        (str(log.get("prescription_id", "")), str(log.get("medicine_key", "")), str(log.get("slot", ""))): log
        for log in dose_logs
        if str(log.get("date", "")) == active_date
    }

    supply_lookup = {
        (str(item.get("prescription_id", "")), str(item.get("medicine_key", ""))): {
            "remaining_units": int(item.get("remaining_units", 0)),
            "refill_threshold": int(item.get("refill_threshold", 5)),
            "unit_label": item.get("unit_label", "doses"),
        }
        for item in supplies
    }

    confirmed_keys: set[tuple[str, str]] = set()
    for prescription in prescriptions:
        rx_id = prescription["id"]
        for line in prescription["lines"]:
            key = (rx_id, medicine_key(line["label"]))
            confirmed_keys.add(key)
            line["supply"] = supply_lookup.get(key)

    for group in schedule:
        slot = group["slot"]
        for item in group["items"]:
            med_key = medicine_key(item["label"])
            item_key = (item["prescription_id"], med_key, slot)
            log = log_lookup.get(item_key)
            item["dose_status"] = log["status"] if log else "pending"
            item["logged_at"] = log.get("logged_at") if log else None
            item["supply"] = supply_lookup.get((item["prescription_id"], med_key))

    reminders = build_reminders(schedule, now=now)
    adherence = compute_adherence(schedule)
    refill_alerts = build_refill_alerts(supplies, confirmed_keys)

    return {
        "date": active_date,
        "adherence": adherence,
        "reminders": reminders,
        "refill_alerts": refill_alerts,
        "schedule": schedule,
        "prescriptions": prescriptions,
    }


def record_dose_log(
    db,
    profile: dict,
    record: dict,
    line: dict,
    slot: str,
    status: str,
    target_date: str | None = None,
    now: datetime | None = None,
) -> dict:
    """Persist a taken/missed/skipped dose log and adjust tracked supply on transitions."""
    analyzed = analyze_prescription_line(line)
    allowed_slots = analyzed["slots"] or ["other"]
    if slot not in allowed_slots:
        raise HTTPException(422, "This medicine is not scheduled for the selected time slot.")

    active_date = target_date or dhaka_today(now)
    med_key = medicine_key(line["label"])
    rx_id = str(record["_id"])
    logged_at = dhaka_now(now).isoformat()

    query = {
        "user_id": profile["user_id"],
        "profile_id": profile["_id"],
        "prescription_id": rx_id,
        "medicine_key": med_key,
        "slot": slot,
        "date": active_date,
    }
    existing = db.dose_logs.find_one(query, {"status": 1})
    previous_status = existing.get("status") if existing else None

    db.dose_logs.update_one(
        query,
        {
            "$set": {
                "label": line["label"],
                "value": line["value"],
                "status": status,
                "logged_at": logged_at,
            },
            "$setOnInsert": query,
        },
        upsert=True,
    )

    # Adjust tracked supply only when crossing the "taken" boundary.
    supply_query = {
        "user_id": profile["user_id"],
        "profile_id": profile["_id"],
        "prescription_id": rx_id,
        "medicine_key": med_key,
    }
    supply = db.medicine_supplies.find_one(supply_query, {"remaining_units": 1})
    if supply is not None:
        current_units = int(supply.get("remaining_units", 0))
        if previous_status != "taken" and status == "taken":
            db.medicine_supplies.update_one(
                supply_query,
                {"$set": {"remaining_units": max(0, current_units - 1), "updated_at": logged_at}},
            )
        elif previous_status == "taken" and status != "taken":
            db.medicine_supplies.update_one(
                supply_query,
                {"$set": {"remaining_units": current_units + 1, "updated_at": logged_at}},
            )

    return {
        "date": active_date,
        "prescription_id": rx_id,
        "label": line["label"],
        "slot": slot,
        "status": status,
        "logged_at": logged_at,
    }


def upsert_medicine_supply(
    db,
    profile: dict,
    record: dict,
    line: dict,
    remaining_units: int,
    refill_threshold: int,
    unit_label: str,
    now: datetime | None = None,
) -> dict:
    """Save user-confirmed remaining supply and threshold for refill alerts."""
    rx_id = str(record["_id"])
    med_key = medicine_key(line["label"])
    updated_at = dhaka_now(now).isoformat()
    query = {
        "user_id": profile["user_id"],
        "profile_id": profile["_id"],
        "prescription_id": rx_id,
        "medicine_key": med_key,
    }
    db.medicine_supplies.update_one(
        query,
        {
            "$set": {
                "label": line["label"],
                "remaining_units": remaining_units,
                "refill_threshold": refill_threshold,
                "unit_label": unit_label.strip(),
                "updated_at": updated_at,
            },
            "$setOnInsert": query,
        },
        upsert=True,
    )
    return {
        "prescription_id": rx_id,
        "label": line["label"],
        "remaining_units": remaining_units,
        "refill_threshold": refill_threshold,
        "unit_label": unit_label.strip(),
        "needs_refill": remaining_units <= refill_threshold,
    }


def find_owned_prescription(db, profile: dict, prescription_id: str) -> dict | None:
    if not ObjectId.is_valid(prescription_id):
        return None
    return db.reports.find_one(
        {
            "_id": ObjectId(prescription_id),
            "profile_id": profile["_id"],
            "user_id": profile["user_id"],
        },
        {"kind": 1, "status": 1, "review": 1},
    )
