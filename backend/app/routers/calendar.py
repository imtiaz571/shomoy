import base64
import hashlib
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from pymongo.errors import DuplicateKeyError
from secrets import token_urlsafe
from urllib.parse import quote, urlencode

from ..core.database import app_state
from ..core.dependencies import owned_profile
from ..services.calendar_sync import acquire_calendar, calendar_binding_scope, refresh_calendar_token, run_calendar_sync
from ..services.google_calendar import API as CALENDAR_API, CalendarError, SCOPE as CALENDAR_SCOPE, calendar_config, calendar_json


router = APIRouter()


@router.get("/api/profiles/{profile_id}/calendar")
def calendar_status(profile=Depends(owned_profile)):
    if not calendar_config():
        return {"available": False, "connected": False}
    binding = app_state.db.calendar_connections.find_one(calendar_binding_scope(profile), {
        "calendar_id": 1, "pending_sync": 1, "sync_error": 1,
    }) or {}
    return {"available": True, "connected": bool(binding.get("calendar_id")),
            "pending": bool(binding.get("pending_sync")), "error": bool(binding.get("sync_error"))}


@router.post("/api/profiles/{profile_id}/calendar/connect")
def connect_calendar(profile=Depends(owned_profile)):
    config = calendar_config()
    if not config:
        raise HTTPException(503, "Google Calendar is unavailable on this server.")
    state, verifier = token_urlsafe(32), token_urlsafe(48)
    now = datetime.now(timezone.utc)
    scope = {**calendar_binding_scope(profile), "calendar_id": {"$exists": False},
             "$or": [{"oauth_claim": {"$exists": False}}, {"oauth_claim_until": {"$lte": now}}]}
    try:
        app_state.db.calendar_connections.update_one(scope, {"$set": {
            "oauth_state": hashlib.sha256(state.encode()).hexdigest(), "oauth_verifier": verifier,
            "oauth_until": now + timedelta(minutes=10),
        }, "$unset": {"oauth_claim": "", "oauth_claim_until": ""}}, upsert=True)
    except DuplicateKeyError as error:
        raise HTTPException(409, "This member is connected or a connection is already being completed.") from error
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    params = {"client_id": config["client_id"], "redirect_uri": config["redirect_uri"], "response_type": "code",
              "scope": CALENDAR_SCOPE, "access_type": "offline", "prompt": "consent", "state": state,
              "code_challenge_method": "S256", "code_challenge": challenge}
    return {"url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)}


@router.post("/api/profiles/{profile_id}/calendar/sync")
def retry_calendar(profile=Depends(owned_profile)):
    return {"synced": run_calendar_sync(profile)}


@router.delete("/api/profiles/{profile_id}/calendar")
def disconnect_calendar(profile=Depends(owned_profile)):
    config = calendar_config()
    if not config:
        raise HTTPException(503, "Google Calendar is unavailable on this server.")
    binding = acquire_calendar(profile)
    if not binding:
        raise HTTPException(409, "Wait for the current calendar update before disconnecting.")
    connections = app_state.db.calendar_connections
    scope = {**calendar_binding_scope(profile), "lease_id": binding["lease_id"]}
    try:
        calendar_json(f"{CALENDAR_API}/calendars/{quote(binding['calendar_id'], safe='')}", method="DELETE",
                      token=refresh_calendar_token(config, binding))
    except CalendarError as error:
        if error.status not in (404, 410):
            connections.update_one(scope, {"$unset": {"lease_until": "", "lease_id": ""}})
            raise HTTPException(502, "Google could not remove this calendar. Try again later.") from error
    connections.delete_one(scope)
    return {"disconnected": True}
