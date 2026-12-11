from bson import ObjectId
from datetime import date, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException

from ..core.database import app_state
from ..core.dependencies import find_profile, owned_active_filter, owned_profile, update_member, visible_profile
from ..core.security import owner
from ..processing.prescription_handwriting import CLOUD_HANDWRITING_PROVIDERS, handwriting_model
from ..routers.medicines import daily_medicine_schedule
from ..safety.confirmation_gate import CONFIRMED, review_status
from ..safety.range_checker import printed_range_status
from ..schemas.account import DailyRoutine
from ..schemas.profile import Member, ProfileShare
from ..services.calendar_sync import queue_calendar_sync
from ..services.document_service import can_read_document
from ..services.medicine_schedule import clock_now, meal_doses
from ..services.profile_service import ACTIVE_PROFILE, PROFILE_FIELDS, member_fields, member_view
from ..services.timeline_service import build_timeline


router = APIRouter()


@router.get("/api/profiles")
def profiles(archived: bool = False, uid: str = Depends(owner)):
    scope = ({"user_id": uid, "archived_at": {"$exists": True}} if archived else
             {**ACTIVE_PROFILE, "$or": [{"user_id": uid}, {"viewers": uid}]})
    return [member_view(profile, uid) for profile in app_state.db.profiles.find(scope, PROFILE_FIELDS)]


@router.post("/api/profiles", status_code=201)
def create_profile(data: Member, uid: str = Depends(owner)):
    profile = {"user_id": uid, **member_fields(data)}
    result = app_state.db.profiles.insert_one(profile)
    return member_view({**profile, "_id": result.inserted_id}, uid)


@router.put("/api/profiles/{profile_id}/routine")
def save_routine(data: DailyRoutine, profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    routine = data.model_dump()
    tomorrow = (clock_now().date() + timedelta(days=1)).isoformat()
    active = app_state.db.medicine_plans.find({
        "profile_id": profile["_id"], "user_id": profile["user_id"], "enabled": True,
        "ends_on": {"$gte": tomorrow}, "meal_basis": {"$exists": True},
    }, {"meal_basis": 1})
    if any(not meal_doses(plan["meal_basis"], routine) for plan in active):
        raise HTTPException(422, "These meal times would overlap doses or move one to another day. Check the routine or edit the affected schedule.")
    update_member(owned_active_filter(profile), {"$set": {"routine": routine, f"routine_history.{tomorrow}": routine}})
    queue_calendar_sync(profile, background_tasks)
    return data


@router.put("/api/profiles/{profile_id}")
def edit_profile(data: Member, profile=Depends(owned_profile)):
    fields = member_fields(data)
    update_member(owned_active_filter(profile), {"$set": fields})
    return member_view({**profile, **fields}, profile["user_id"])


@router.delete("/api/profiles/{profile_id}")
def remove_profile(profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    update_member(owned_active_filter(profile), {"$set": {"archived_at": clock_now().isoformat(), "viewers": []}})
    queue_calendar_sync(profile, background_tasks)
    return {"removed": True}


@router.post("/api/profiles/{profile_id}/restore")
def restore_profile(profile_id: str, uid: str = Depends(owner)):
    profile = find_profile(profile_id, {"user_id": uid, "archived_at": {"$exists": True}})
    update_member({"_id": profile["_id"], "user_id": uid, "archived_at": {"$exists": True}},
                  {"$unset": {"archived_at": ""}, "$set": {"viewers": []}})
    return {"restored": True}


@router.get("/api/profiles/{profile_id}/viewers")
def list_profile_viewers(profile=Depends(owned_profile)):
    ids = [ObjectId(uid) for uid in profile.get("viewers", []) if ObjectId.is_valid(uid)]
    return [{"account_id": str(user["_id"]), "name": user["name"]}
            for user in app_state.db.users.find({"_id": {"$in": ids}}, {"name": 1})]


@router.post("/api/profiles/{profile_id}/viewers")
def grant_profile_viewer(data: ProfileShare, profile=Depends(owned_profile)):
    target = ObjectId(data.account_id)
    if str(target) == profile["user_id"]:
        raise HTTPException(422, "The owner already has access.")
    if not app_state.db.users.find_one({"_id": target}, {"_id": 1}):
        raise HTTPException(404, "Check the SOMOY account ID and try again.")
    scope = {**owned_active_filter(profile), "$or": [{"viewers": str(target)}, {"viewers.24": {"$exists": False}}]}
    result = app_state.db.profiles.update_one(scope, {"$addToSet": {"viewers": str(target)}})
    if not result.matched_count:
        raise HTTPException(409, "This profile is unavailable or already has 25 viewers.")
    return {"granted": True}


@router.delete("/api/profiles/{profile_id}/viewers/{account_id}")
def revoke_profile_viewer(account_id: str, profile=Depends(owned_profile)):
    if not ObjectId.is_valid(account_id):
        raise HTTPException(404, "Account not found.")
    update_member(owned_active_filter(profile), {"$pull": {"viewers": str(ObjectId(account_id))}})
    return {"revoked": True}


@router.get("/api/profiles/{profile_id}")
def profile_details(profile=Depends(visible_profile), record_id: str | None = None, include_results: bool = True):
    scope = {"profile_id": profile["_id"], "user_id": profile["user_id"]}
    if record_id is not None:
        scope["_id"] = ObjectId(record_id) if ObjectId.is_valid(record_id) else None
    records = app_state.db.reports.find(
        scope,
        {"filename": 1, "kind": 1, "review": 1, "status": 1, "content_type": 1, "category": 1,
         "thumbnail_size": 1, "has_thumbnail": {"$ne": [{"$type": "$thumbnail"}, "missing"]}},
    ).sort("_id", -1)
    reports = []
    for record in records:
        status = review_status(record)
        if profile.get("access") == "viewer" and status != CONFIRMED:
            continue
        kind = record.get("kind", "report")
        review = record.get("review") if status == CONFIRMED else None
        if review and not include_results:
            review = {key: review[key] for key in ("recorded_on", "doctor") if key in review}
        elif review and kind == "report":
            review = {**review, "lines": [
                {**line, "range_status": printed_range_status(line["value"], line.get("detail", ""))}
                for line in review["lines"]
            ]}
        handwriting = handwriting_model() if (
            record_id is not None and profile.get("access") == "owner" and status != CONFIRMED
        ) else None
        if not can_read_document(kind, record.get("content_type"), handwriting):
            handwriting = None
        reports.append({
            "id": str(record["_id"]), "filename": record["filename"],
            "kind": kind, "status": status, "review": review,
            "category": record.get("category"),
            "uploaded_on": record["_id"].generation_time.astimezone(clock_now().tzinfo).date().isoformat(),
            "content_type": record.get("content_type"),
            "has_thumbnail": bool(record.get("has_thumbnail")),
            "thumbnail_size": record.get("thumbnail_size") if record.get("has_thumbnail") else None,
            "handwriting_available": bool(handwriting),
            "handwriting_provider": CLOUD_HANDWRITING_PROVIDERS.get(handwriting),
        })
    data = member_view(profile, profile["user_id"])
    if profile.get("access") == "viewer" and not data["simple_mode"]:
        data["caregiver_phone"] = ""
    return {**data, "access": profile.get("access", "owner"), "reports": reports}


@router.get("/api/profiles/{profile_id}/dashboard")
def profile_dashboard(on: date | None = None, profile=Depends(visible_profile)):
    """Everything the dashboard shows, in one request instead of two."""
    return {"documents": profile_details(profile, include_results=False)["reports"],
            "schedule": daily_medicine_schedule(on=on, profile=profile)}


@router.get("/api/profiles/{profile_id}/timeline")
def profile_timeline(profile=Depends(visible_profile)):
    records = app_state.db.reports.find(
        {"profile_id": profile["_id"], "user_id": profile["user_id"],
         "$or": [{"status": CONFIRMED}, {"status": {"$exists": False}}]},
        {"filename": 1, "kind": 1, "review": 1, "status": 1},
    )
    return build_timeline(records)
