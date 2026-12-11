from fastapi import HTTPException

from ..core.database import app_state
from ..schemas.account import DailyRoutine
from ..services.medicine_schedule import clock_now


ACTIVE_PROFILE = {"archived_at": {"$exists": False}}
PROFILE_FIELDS = {"name": 1, "user_id": 1, "relationship": 1, "date_of_birth": 1, "gender": 1,
                  "routine": 1, "is_self": 1, "simple_mode": 1, "caregiver_phone": 1}


def profile_routine(profile):
    return {**DailyRoutine().model_dump(), **(profile.get("routine") or {})}


def clean_name(value):
    if not value.strip():
        raise HTTPException(422, "Enter a name.")
    return value.strip()


def member_fields(data):
    if data.date_of_birth and data.date_of_birth > clock_now().date():
        raise HTTPException(422, "Choose a date of birth in the past or today.")
    fields = {"name": clean_name(data.name), "relationship": data.relationship.strip(),
              "date_of_birth": data.date_of_birth.isoformat() if data.date_of_birth else None,
              "gender": data.gender.strip()}
    if data.simple_mode is not None:
        fields["simple_mode"] = data.simple_mode
    if data.caregiver_phone is not None:
        fields["caregiver_phone"] = data.caregiver_phone
    return fields


def member_view(profile, uid):
    return {"id": str(profile["_id"]), "name": profile["name"],
            "relationship": profile.get("relationship", ""), "date_of_birth": profile.get("date_of_birth"),
            "gender": profile.get("gender", ""), "is_self": profile.get("is_self", False),
            "simple_mode": profile.get("simple_mode", False),
            "caregiver_phone": profile.get("caregiver_phone", "") if profile.get("simple_mode") or profile["user_id"] == uid else "",
            "access": "owner" if profile["user_id"] == uid else "viewer"}


def ensure_personal_profile(user, preferences):
    if preferences.care_mode in ("self", "both"):
        app_state.db.profiles.update_one(
            {"_id": user["_id"], "user_id": str(user["_id"])},
            {"$setOnInsert": {"name": user["name"], "is_self": True, "relationship": "Self", "routine": preferences.routine.model_dump()}},
            upsert=True,
        )
