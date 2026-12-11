from bson import ObjectId
from fastapi import Depends, HTTPException

from ..core.database import app_state
from ..core.security import owner
from ..services.profile_service import ACTIVE_PROFILE


def find_profile(profile_id, scope):
    profile = None
    if ObjectId.is_valid(profile_id):
        profile = app_state.db.profiles.find_one({"_id": ObjectId(profile_id), **scope})
    if profile is None:
        raise HTTPException(404, "Family member not found.")
    return profile


def owned_profile(profile_id: str, uid: str = Depends(owner)):
    return find_profile(profile_id, {**ACTIVE_PROFILE, "user_id": uid})


def visible_profile(profile_id: str, uid: str = Depends(owner)):
    profile = find_profile(profile_id, {**ACTIVE_PROFILE, "$or": [{"user_id": uid}, {"viewers": uid}]})
    return {**profile, "access": "owner" if profile["user_id"] == uid else "viewer"}


def owned_active_filter(profile):
    return {"_id": profile["_id"], "user_id": profile["user_id"], **ACTIVE_PROFILE}


def update_member(scope, update):
    result = app_state.db.profiles.update_one(scope, update)
    if not result.matched_count:
        raise HTTPException(404, "Family member not found.")
