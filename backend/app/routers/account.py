from fastapi import APIRouter, Depends

from ..core.security import owner
from ..routers.profiles import profiles


router = APIRouter()


@router.get("/api/account")
def account(uid: str = Depends(owner), include_profiles: bool = False):
    if include_profiles:
        return {"id": uid, "profiles": profiles(uid=uid)}
    return {"id": uid}
