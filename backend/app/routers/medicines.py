import hashlib
from bson import ObjectId
from datetime import date, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pymongo.errors import DuplicateKeyError
from typing import Annotated

from ..core.database import app_state
from ..core.dependencies import owned_profile, visible_profile
from ..core.security import owner
from ..schemas.medicine import DoseLogRequest, SnoozeDose, SupplyUpdateRequest
from ..services.calendar_sync import queue_calendar_sync
from ..services.medicine_schedule import DoseLog, ManualSchedule, ScheduleForm, Supply, adherence, clock_now, daily_dose_history, doses_remaining, proposed_schedule, recorded_taken, slots
from ..services.medicine_service import build_medicine_dashboard, find_owned_prescription, record_dose_log, upsert_medicine_supply, validate_confirmed_medicine
from ..services.plan_service import medicine_data, owned_medicine_plan, refill_due, update_plan
from ..services.profile_service import ACTIVE_PROFILE, profile_routine
from ..utils.time_utils import dhaka_today


router = APIRouter()


@router.get("/api/profiles/{profile_id}/medicines")
def medicine_schedule(profile=Depends(owned_profile), day: Annotated[date | None, Query()] = None):
    active_date = day.isoformat() if day else dhaka_today()
    db = app_state.db
    base_filter = {"profile_id": profile["_id"], "user_id": profile["user_id"]}
    records = list(db.reports.find(
        {**base_filter, "kind": "prescription"},
        {"filename": 1, "kind": 1, "review": 1, "status": 1},
    ))
    dose_logs = list(db.dose_logs.find({**base_filter, "date": active_date}))
    supplies = list(db.medicine_supplies.find(base_filter))
    return build_medicine_dashboard(records, dose_logs, supplies, target_date=active_date)


@router.post("/api/profiles/{profile_id}/medicines/dose")
def log_medicine_dose(payload: DoseLogRequest, profile=Depends(owned_profile)):
    db = app_state.db
    record = find_owned_prescription(db, profile, payload.prescription_id)
    record, line = validate_confirmed_medicine(record, payload.label)
    active_date = payload.day.isoformat() if payload.day else dhaka_today()
    return record_dose_log(db, profile, record, line, payload.slot, payload.status, target_date=active_date)


@router.post("/api/profiles/{profile_id}/medicines/supply")
def update_medicine_supply(payload: SupplyUpdateRequest, profile=Depends(owned_profile)):
    db = app_state.db
    record = find_owned_prescription(db, profile, payload.prescription_id)
    record, line = validate_confirmed_medicine(record, payload.label)
    return upsert_medicine_supply(
        db,
        profile,
        record,
        line,
        payload.remaining_units,
        payload.refill_threshold,
        payload.unit_label,
    )


@router.get("/api/profiles/{profile_id}/medicine-schedule")
def daily_medicine_schedule(on: date | None = None, profile=Depends(visible_profile), include_daily_history: bool = False):
    now = clock_now()
    today = now.date().isoformat()
    day = on or now.date()
    # Owners also see history, which comes from the same plan query.
    historical_plans = None if profile.get("access") == "viewer" else []
    scope, verified, plans = medicine_data(profile, all_plans=historical_plans)
    routine = profile_routine(profile)
    history = []
    current_ids = {plan["_id"] for plan in plans}
    for plan in historical_plans or []:
        superseded = plan["_id"] not in current_ids
        if superseded or plan["ends_on"] < today or "stopped_at" in plan:
            history.append({"id": str(plan["_id"]), "report_id": str(plan["report_id"]) if plan["report_id"] else None,
                            "label": plan.get("source_label", "Earlier medication schedule"), "ends_on": plan["ends_on"],
                            "status": "superseded" if superseded else "stopped" if "stopped_at" in plan else "completed"})
    already_scheduled = {(plan["report_id"], plan["line_index"], plan["source_version"]) for plan in plans}
    selected_slots = [(plan, slots(plan, day, now)) for plan in plans]
    daily_history = {}
    if include_daily_history:
        daily_history = {"daily_history": daily_dose_history(plans, day, now)}
    return {
        **daily_history,
        "today": today, "on": day.isoformat(), "timezone": "Asia/Dhaka", "adherence": adherence(plans, now),
        "server_now": now.isoformat(), "routine": routine if profile.get("access") != "viewer" else None,
        "reminders_enabled": profile.get("access") != "viewer" and ("routine" not in profile or routine["reminders"]),
        "today_due": sum(dose["status"] == "due" for plan in plans for dose in slots(plan, now.date(), now)),
        "prescription_lines": [{**medicine, "proposal": proposed_schedule(medicine, routine, now.date())}
                               for key, medicine in verified.items() if key[0] is not None and key not in already_scheduled]
        if profile.get("access") != "viewer" else [],
        "plans": [
            {**verified[plan["report_id"], plan["line_index"], plan["source_version"]],
             "id": str(plan["_id"]), "starts_on": plan["starts_on"], "ends_on": plan["ends_on"],
             "active": plan["enabled"] and plan["ends_on"] >= today, "doses": doses,
             "remaining": doses_remaining(plan), "refill_at": plan["refill_at"],
             "refill_due": refill_due(plan, today)} for plan, doses in selected_slots
            if (plan["enabled"] and plan["ends_on"] >= today) or doses
        ],
        "history": sorted(history, key=lambda plan: plan["ends_on"], reverse=True),
    }


@router.get("/api/medicine-summary")
def family_medicine_summary(uid: str = Depends(owner)):
    now = clock_now()
    today = now.date().isoformat()
    result = []
    members = list(app_state.db.profiles.find({"user_id": uid, **ACTIVE_PROFILE}, {"user_id": 1}))
    ids = [profile["_id"] for profile in members]
    # Two queries for the whole family instead of two per member.
    records, stored_plans = {}, {}
    for record in app_state.db.reports.find({"user_id": uid, "profile_id": {"$in": ids}, "kind": "prescription"},
                                            {"review": 1, "status": 1, "review_revision": 1, "profile_id": 1}):
        records.setdefault(record["profile_id"], []).append(record)
    for plan in app_state.db.medicine_plans.find({"user_id": uid, "profile_id": {"$in": ids}}):
        stored_plans.setdefault(plan["profile_id"], []).append(plan)
    for profile in members:
        _, _, plans = medicine_data(profile, records=records.get(profile["_id"], []),
                                    stored_plans=stored_plans.get(profile["_id"], []))
        result.append({
            "profile_id": str(profile["_id"]), "today": today,
            "adherence": adherence(plans, now), "refills": sum(refill_due(plan, today) for plan in plans),
            "due_today": sum(dose["status"] == "due" for plan in plans for dose in slots(plan, now.date(), now)),
        })
    return result


@router.post("/api/profiles/{profile_id}/medicine-schedule", status_code=201)
def create_medicine_schedule(data: ScheduleForm, profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    now = clock_now()
    if data.starts_on < now.date():
        raise HTTPException(422, "Choose today or a future start date in Dhaka time.")
    scope, verified, _ = medicine_data(profile)
    report_id = ObjectId(data.report_id) if ObjectId.is_valid(data.report_id) else None
    key = (report_id, data.line_index, data.source_version)
    if key not in verified:
        raise HTTPException(409, "Review the current confirmed prescription before scheduling this medicine.")
    plans = app_state.db.medicine_plans
    source = {**scope, "report_id": report_id, "line_index": data.line_index, "source_version": data.source_version}
    today = now.date().isoformat()
    routine = profile_routine(profile)
    proposed = proposed_schedule(verified[key], routine, data.starts_on)
    if proposed.get("requires_special_schedule"):
        raise HTTPException(422, "These instructions do not describe a regular daily schedule. Refer to the confirmed prescription.")
    attributes = proposed["doses"] if [dose["at"] for dose in proposed["doses"]] == sorted(data.times) else []
    if data.follow_meals and not (attributes and proposed["meal_basis"]):
        raise HTTPException(422, "Check the proposed meal-based times before using the meal routine.")
    plans.update_many({**source, "enabled": True, "ends_on": {"$lt": today}}, {"$set": {"enabled": False}})
    plan = {**source, "times": sorted(data.times), "starts_on": data.starts_on.isoformat(),
            "ends_on": data.ends_on.isoformat(), "supply_total": data.doses_on_hand,
            "refill_at": data.refill_at, "enabled": True, "revision": 0, "source_label": verified[key]["label"],
            "history": [{"action": "created", "at": now.isoformat()}]}
    if attributes:
        plan["dose_attributes"] = attributes
    if data.follow_meals:
        plan.update(meal_basis=proposed["meal_basis"], routine_from=today)
    try:
        result = plans.insert_one(plan)
    except DuplicateKeyError:
        existing = plans.find_one({**source, "enabled": True})
        if existing and all(existing.get(field) == plan[field] for field in (
            "times", "starts_on", "ends_on", "supply_total", "refill_at",
        )):
            if bool(existing.get("meal_basis")) == data.follow_meals:
                return {"id": str(existing["_id"])}
        raise HTTPException(409, "Stop the current schedule for this prescription row before adding another.")
    queue_calendar_sync(profile, background_tasks)
    return {"id": str(result.inserted_id)}


@router.post("/api/profiles/{profile_id}/medicine-schedule/manual", status_code=201)
def add_manual_medicine(data: ManualSchedule, profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    now = clock_now()
    if data.starts_on < now.date():
        raise HTTPException(422, "Choose today or a future start date in Dhaka time.")
    submitted = data.model_dump(mode="json", exclude={"submission_id"})
    for field in ("label", "dosage", "meal_instruction"):
        submitted[field] = submitted[field].strip()
    submitted["times"] = sorted(submitted["times"])
    source = {"profile_id": profile["_id"], "user_id": profile["user_id"], "report_id": None, "line_index": 0,
              "source_version": hashlib.sha256(data.submission_id.encode()).hexdigest()}
    plan_id = ObjectId(hashlib.sha256(f"{profile['_id']}:{data.submission_id}".encode()).hexdigest()[:24])
    plan = {**source, "_id": plan_id, "manual_confirmation": submitted, "source_label": submitted["label"],
            "times": submitted["times"], "starts_on": submitted["starts_on"], "ends_on": submitted["ends_on"],
            "supply_total": None, "refill_at": 3, "enabled": True, "revision": 0,
            "history": [{"action": "created", "at": now.isoformat()}]}
    plans = app_state.db.medicine_plans
    try:
        plans.insert_one(plan)
    except DuplicateKeyError:
        existing = plans.find_one({**source, "_id": plan_id}, {"manual_confirmation": 1})
        if existing is None or existing["manual_confirmation"] != submitted:
            raise HTTPException(409, "This entry was already submitted. Reopen the form to add a different medicine.")
    queue_calendar_sync(profile, background_tasks)
    return {"id": str(plan_id)}


@router.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/dose")
def log_scheduled_dose(plan_id: str, data: DoseLog, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    now = clock_now()
    if not any(dose["at"] == data.at and dose["status"] != "upcoming" for dose in slots(plan, data.on, now)):
        raise HTTPException(422, "Choose a scheduled dose that is already due.")
    return update_plan(query, {f"dose_log.{data.on.isoformat()}.{data.at}": data.status}, "dose_logged")


@router.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/supply")
def update_scheduled_supply(plan_id: str, data: Supply, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    if not plan["enabled"] or plan["ends_on"] < clock_now().date().isoformat():
        raise HTTPException(409, "Only an active schedule can track a refill.")
    total = None if data.doses_on_hand is None else data.doses_on_hand + recorded_taken(plan)
    return update_plan(query, {"supply_total": total, "refill_at": data.refill_at}, "supply_updated")


@router.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/snooze")
def snooze_scheduled_dose(plan_id: str, data: SnoozeDose, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    now = clock_now()
    if data.on != now.date() or not any(dose["at"] == data.at and dose["status"] == "due" for dose in slots(plan, data.on, now)):
        raise HTTPException(422, "Choose a due dose from today's schedule.")
    until = (now + timedelta(minutes=10)).isoformat()
    return {**update_plan(query, {f"snooze.{data.on.isoformat()}.{data.at}": until}, "snoozed"),
            "snoozed_until": until}


@router.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/stop")
def stop_medicine_schedule(plan_id: str, profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    query, plan = owned_medicine_plan(plan_id, profile)
    if not plan["enabled"]:
        return {"saved": True}
    result = update_plan(query, {"enabled": False, "stopped_at": clock_now().isoformat()}, "stopped")
    queue_calendar_sync(profile, background_tasks)
    return result
