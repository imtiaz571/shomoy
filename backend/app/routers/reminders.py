import jwt
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.errors import DuplicateKeyError
from secrets import compare_digest

from ..core.database import app_state
from ..core.dependencies import owned_profile
from ..schemas.reminder import PushDoseAction
from ..services.calendar_sync import run_calendar_sync
from ..services.google_calendar import calendar_config
from ..services.medicine_schedule import DoseLog, clock_now, slots
from ..services.plan_service import medicine_data, owned_medicine_plan, update_plan
from ..services.profile_service import ACTIVE_PROFILE
from ..services.web_push import PushSubscription, deliver_notification, group_payload, push_public_key, upcoming_events


router = APIRouter()


@router.get("/api/profiles/{profile_id}/push")
def push_settings(profile=Depends(owned_profile)):
    return {"public_key": push_public_key()}


@router.put("/api/profiles/{profile_id}/push")
def subscribe_push(data: PushSubscription, profile=Depends(owned_profile)):
    if not push_public_key():
        raise HTTPException(503, "Background reminders are unavailable on this server.")
    if not profile.get("routine", {}).get("reminders"):
        raise HTTPException(409, "Enable reminders for this profile before subscribing this device.")
    scope = {"profile_id": profile["_id"], "user_id": profile["user_id"], "subscription.endpoint": data.endpoint}
    try:
        app_state.db.push_subscriptions.update_one(scope, {"$set": {"subscription": data.model_dump()}}, upsert=True)
    except DuplicateKeyError:
        app_state.db.push_subscriptions.update_one(scope, {"$set": {"subscription": data.model_dump()}})
    return {"subscribed": True}


@router.get("/api/reminders/dispatch")
def dispatch_reminders(auth: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    secret = os.getenv("SOMOY_REMINDER_SECRET", "")
    push_ready = bool(push_public_key())
    calendar_ready = bool(calendar_config())
    if not secret or not (push_ready or calendar_ready) or not compare_digest(auth.credentials.encode(), secret.encode()):
        raise HTTPException(401, "Reminder dispatch is unavailable.")
    db = app_state.db
    now = clock_now()
    jobs = []
    for profile in db.profiles.find({**ACTIVE_PROFILE, "routine.reminders": True}) if push_ready else []:
        subscriptions = list(db.push_subscriptions.find({"profile_id": profile["_id"], "user_id": profile["user_id"]}))
        if not subscriptions:
            continue
        _, verified, plans = medicine_data(profile)
        groups = {}
        for plan in plans:
            medicine = verified[plan["report_id"], plan["line_index"], plan["source_version"]]
            for kind, dose, marker in upcoming_events(plan, now):
                day = dose.get("on", now.date().isoformat())
                groups.setdefault((kind, day, dose["at"], marker), []).append((plan, medicine, dose))
        for (kind, _, at, marker), items in groups.items():
            payload = group_payload(profile, kind, at, marker, items, now, app_state.secret)
            jobs.extend((device, payload) for device in subscriptions)
    with ThreadPoolExecutor(max_workers=8) as pool:
        sent = sum(pool.map(lambda job: deliver_notification(db, *job, now), jobs))
        calendars = db.calendar_connections.find(
            {"pending_sync": True, "calendar_id": {"$exists": True}}, {"user_id": 1},
        ).limit(4) if calendar_ready else []
        synced = sum(pool.map(run_calendar_sync, calendars))
    return {"sent": sent, "calendars_synced": synced}


@router.post("/api/reminders/dose-action")
def push_dose_action(data: PushDoseAction):
    try:
        decoded = jwt.decode(data.token, app_state.secret, algorithms=["HS256"], audience="somoy-dose-action",
                             options={"require": ["exp", "sub"]})
        dose = DoseLog(on=decoded["day"], at=decoded["at"], status="taken" if data.action == "snooze" else data.action)
        profile = owned_profile(decoded["profile"], decoded["sub"])
        plan_ids = [str(item) for item in decoded.get("plans") or [decoded["plan"]]]
        event = decoded["event"]
    except (jwt.InvalidTokenError, KeyError, ValueError) as exc:
        raise HTTPException(401, "Open SOMOY to log this dose.") from exc
    now = clock_now()
    crosses_midnight = dose.on == now.date() - timedelta(days=1) and event.startswith(now.date().isoformat())
    if not profile.get("routine", {}).get("reminders") or (dose.on != now.date() and not crosses_midnight):
        raise HTTPException(409, "Open SOMOY to log this dose.")
    day_key = dose.on.isoformat()
    handled = 0
    for plan_id in plan_ids:
        try:
            query, plan = owned_medicine_plan(plan_id, profile)
        except HTTPException:
            continue
        if not any(slot["at"] == dose.at and slot["status"] == "due" for slot in slots(plan, dose.on, now)):
            continue
        if data.action == "snooze":
            stored = plan.get("snooze", {}).get(day_key, {}).get(dose.at)
            if stored and stored != event:
                handled += 1
                continue
            update = ({f"snooze.{day_key}.{dose.at}": (now + timedelta(minutes=10)).isoformat()}, "snoozed")
        else:
            update = ({f"dose_log.{day_key}.{dose.at}": dose.status}, "dose_logged")
        try:
            update_plan(query, *update)
        except HTTPException:
            # This plan changed meanwhile; still record the other medicines in the reminder.
            continue
        handled += 1
    if not handled:
        raise HTTPException(409, "This dose has already been logged or is no longer scheduled.")
    return {"saved": True, "count": handled}
