import jwt
from argon2 import PasswordHasher
from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..core.database import app_state
from ..schemas.account import AccountPreferences
from ..services.profile_service import ensure_personal_profile


hasher = PasswordHasher()
# A session lasts 30 days, and the app renews it while it is in use, so people who open SOMOY at least
# once a month stay signed in.
SESSION_LIFETIME = timedelta(days=30)


def access_token(uid):
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": uid, "iat": now, "exp": now + SESSION_LIFETIME}, app_state.secret, algorithm="HS256")


def session(user):
    # The personal profile is created once per sign-in, not on every profile list.
    if user.get("preferences"):
        ensure_personal_profile(user, AccountPreferences.model_validate(user["preferences"]))
    uid = str(user["_id"])
    return {"access_token": access_token(uid), "user": {"id": uid, "name": user["name"]}}


def owner(auth: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    try:
        # The leeway absorbs clock differences between serverless instances, which would otherwise make a
        # token issued a moment ago look issued in the future.
        return jwt.decode(auth.credentials, app_state.secret, algorithms=["HS256"], leeway=60,
                          options={"require": ["sub", "exp"]})["sub"]
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Please sign in again.")
