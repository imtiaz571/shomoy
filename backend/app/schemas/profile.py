from datetime import date
from pydantic import BaseModel, Field


class Member(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    relationship: str = Field(default="", max_length=60)
    date_of_birth: date | None = None
    gender: str = Field(default="", max_length=60)
    simple_mode: bool | None = None
    caregiver_phone: str | None = Field(default=None, max_length=24, pattern=r"^(?:\+?[0-9][0-9 -]{5,22}[0-9])?$")


class ProfileShare(BaseModel):
    account_id: str = Field(pattern=r"^[a-fA-F0-9]{24}$")
