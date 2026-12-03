from typing import Literal

from pydantic import BaseModel, Field


class AssistantQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=320, pattern=r"\S")
    language: Literal["bn", "en"] = "bn"
