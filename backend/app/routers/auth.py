import hashlib
import os
from argon2.exceptions import VerifyMismatchError
from bson import ObjectId
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pymongo.errors import DuplicateKeyError
from starlette.responses import RedirectResponse

from ..core.database import app_state
from ..core.dependencies import owned_active_filter
from ..core.security import access_token, hasher, owner, session
from ..schemas.account import AccountPreferences, FirebaseSession
from ..services.calendar_sync import calendar_binding_scope, run_calendar_sync
from ..services.firebase_auth import firebase_api_key, verified_firebase_user
from ..services.google_calendar import API as CALENDAR_API, CalendarError, SCOPE as CALENDAR_SCOPE, calendar_config, calendar_json, exchange_token, seal_token
from ..services.profile_service import clean_name, ensure_personal_profile


router = APIRouter()


@router.get("/api/auth/firebase-config")
def firebase_config():
    return {"api_key": firebase_api_key(),
            "auth_domain": os.getenv("SOMOY_FIREBASE_AUTH_DOMAIN", "somoy-auth.firebaseapp.com").strip(),
            "project_id": os.getenv("SOMOY_FIREBASE_PROJECT_ID", "somoy-auth").strip()}


@router.post("/api/auth/refresh")
def refresh_session(uid: str = Depends(owner)):
    """Swap a still-valid session for a fresh one, so active users are not signed out."""
    if not app_state.db.users.find_one({"_id": ObjectId(uid)}, {"_id": 1}):
        raise HTTPException(401, "Please sign in again.")
    return {"access_token": access_token(uid)}


@router.post("/api/auth/firebase-session")
def firebase_session(data: FirebaseSession):
    firebase_uid, email, display_name = verified_firebase_user(data.id_token)
    users = app_state.db.users
    linked = users.find_one({"firebase_uid": firebase_uid})
    if linked:
        return session(linked)
    existing = users.find_one({"email": email})
    if existing:
        password_hash = existing.get("password_hash")
        if existing.get("firebase_uid") or not password_hash:
            raise HTTPException(409, "This email is linked to another Firebase account.")
        try:
            hasher.verify(password_hash, data.previous_password)
        except VerifyMismatchError as error:
            raise HTTPException(409, {"code": "previous_password_required", "message":
                "Enter your previous SOMOY password to link your existing records."}) from error
        try:
            updated = users.update_one({"_id": existing["_id"], "password_hash": password_hash,
                                        "firebase_uid": {"$exists": False}},
                                       {"$set": {"firebase_uid": firebase_uid}, "$unset": {"password_hash": ""}})
        except DuplicateKeyError as error:
            raise HTTPException(409, "Account sign-in changed. Sign in again.") from error
        if updated.modified_count or users.find_one({"_id": existing["_id"], "firebase_uid": firebase_uid}):
            return session(existing)
        raise HTTPException(409, "Account sign-in changed. Sign in again.")
    user = {"firebase_uid": firebase_uid, "email": email, "name": clean_name(data.name or display_name or email),
            "preferences": data.preferences.model_dump()}
    try:
        users.insert_one(user)
    except DuplicateKeyError as error:
        linked = users.find_one({"firebase_uid": firebase_uid})
        if linked:
            return session(linked)
        raise HTTPException(409, "Account sign-in changed. Sign in again.") from error
    return session(user)


@router.get("/api/auth/preferences")
def account_preferences(uid: str = Depends(owner)):
    user = app_state.db.users.find_one({"_id": ObjectId(uid)}, {"preferences": 1})
    return (user or {}).get("preferences", AccountPreferences().model_dump())


@router.put("/api/auth/preferences")
def save_account_preferences(data: AccountPreferences, uid: str = Depends(owner)):
    user = app_state.db.users.find_one({"_id": ObjectId(uid)}, {"name": 1})
    if not user:
        raise HTTPException(404, "Account not found.")
    ensure_personal_profile(user, data)
    app_state.db.users.update_one({"_id": user["_id"]}, {"$set": {"preferences": data.model_dump()}})
    return data


@router.get("/api/auth/google-calendar/callback")
def finish_calendar_connect(background_tasks: BackgroundTasks, state: str = "", code: str = ""):
    config = calendar_config()
    if not config or not state:
        return RedirectResponse("/medicines?calendar=failed", status_code=303)
    state_hash = hashlib.sha256(state.encode()).hexdigest()
    now = datetime.now(timezone.utc)
    binding = app_state.db.calendar_connections.find_one_and_update(
        {"oauth_state": state_hash, "oauth_until": {"$gt": now},
         "calendar_id": {"$exists": False}},
        {"$unset": {"oauth_state": "", "oauth_verifier": "", "oauth_until": ""},
         "$set": {"oauth_claim": state_hash, "oauth_claim_until": now + timedelta(minutes=10)}},
    )
    if binding is None:
        return RedirectResponse("/medicines?calendar=failed", status_code=303)
    profile = {"_id": binding["_id"], "user_id": binding["user_id"]}
    scope = {**calendar_binding_scope(profile), "oauth_claim": state_hash}
    outcome = "failed"
    try:
        if code and app_state.db.profiles.find_one(owned_active_filter(profile), {"_id": 1}):
            tokens = exchange_token(config, grant_type="authorization_code", code=code,
                                    redirect_uri=config["redirect_uri"], code_verifier=binding["oauth_verifier"])
            if (tokens.get("access_token") and tokens.get("refresh_token")
                    and CALENDAR_SCOPE in tokens.get("scope", "").split()):
                response = calendar_json(f"{CALENDAR_API}/calendars", method="POST",
                                         token=tokens["access_token"],
                                         body={"summary": "SOMOY Medicines", "timeZone": "Asia/Dhaka"})
                if response.get("id"):
                    app_state.db.calendar_connections.update_one(scope, {"$set": {
                        "calendar_id": response["id"], "token": seal_token(config, profile["_id"], tokens["refresh_token"]),
                        "pending_sync": True, "revision": 0,
                    }})
                    background_tasks.add_task(run_calendar_sync, profile)
                    outcome = "connected"
    except CalendarError:
        pass
    finally:
        app_state.db.calendar_connections.update_one(scope, {"$unset": {"oauth_claim": "", "oauth_claim_until": ""}})
    return RedirectResponse(f"/medicines?id={profile['_id']}&calendar={outcome}", status_code=303)
