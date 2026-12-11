from datetime import datetime, timedelta, timezone
from pymongo import ReturnDocument
from secrets import token_urlsafe

from ..core.database import app_state
from ..core.dependencies import owned_active_filter
from ..services.google_calendar import CalendarError, calendar_config, calendar_events, exchange_token, open_token, sync_events
from ..services.medicine_schedule import clock_now
from ..services.plan_service import medicine_data


def calendar_binding_scope(profile):
    return {"_id": profile["_id"], "user_id": profile["user_id"]}


def acquire_calendar(profile):
    now = datetime.now(timezone.utc)
    return app_state.db.calendar_connections.find_one_and_update(
        {**calendar_binding_scope(profile), "calendar_id": {"$exists": True},
         "$or": [{"lease_until": {"$exists": False}}, {"lease_until": {"$lte": now}}]},
        {"$set": {"lease_until": now + timedelta(minutes=10), "lease_id": token_urlsafe(24)}},
        return_document=ReturnDocument.AFTER,
    )


def refresh_calendar_token(config, binding):
    result = exchange_token(config, grant_type="refresh_token", refresh_token=open_token(config, binding))
    if not result.get("access_token"):
        raise CalendarError()
    return result["access_token"]


def run_calendar_sync(profile):
    config = calendar_config()
    if not config:
        return False
    binding = acquire_calendar(profile)
    if not binding:
        return False
    connections = app_state.db.calendar_connections
    lease = {**calendar_binding_scope(profile), "lease_id": binding["lease_id"]}
    try:
        current = app_state.db.profiles.find_one(owned_active_filter(profile))
        events = {}
        # Turning reminders off empties the calendar but keeps it connected, so turning them back on restores it.
        if current is not None and current.get("routine", {}).get("reminders", True):
            _, verified, plans = medicine_data(current)
            events = calendar_events(verified, plans, clock_now())
        sync_events(binding["calendar_id"], refresh_calendar_token(config, binding), events)
        connections.update_one({**lease, "revision": binding["revision"]},
                               {"$set": {"pending_sync": False}, "$unset": {"sync_error": ""}})
        return True
    except CalendarError:
        connections.update_one(lease, {"$set": {"sync_error": True, "pending_sync": True}})
        return False
    finally:
        connections.update_one(lease, {"$unset": {"lease_until": "", "lease_id": ""}})


def queue_calendar_sync(profile, tasks=None):
    if not calendar_config():
        return
    result = app_state.db.calendar_connections.update_one(
        {**calendar_binding_scope(profile), "calendar_id": {"$exists": True}},
        {"$set": {"pending_sync": True}, "$inc": {"revision": 1}},
    )
    if tasks is not None and result.matched_count:
        tasks.add_task(run_calendar_sync, profile)
