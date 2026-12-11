from pydantic import BaseModel, Field
from typing import Literal


class PushDoseAction(BaseModel):
    token: str = Field(min_length=1, max_length=2048)
    action: Literal["taken", "skipped", "snooze"]
