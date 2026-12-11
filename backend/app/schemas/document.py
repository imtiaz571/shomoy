from datetime import date
from pydantic import BaseModel, Field
from typing import Literal


class DocumentRename(BaseModel):
    filename: str = Field(max_length=1000)


class ReviewedLine(BaseModel):
    label: str = Field(min_length=1, max_length=160, pattern=r"\S")
    value: str = Field(default="", max_length=250)
    detail: str = Field(default="", max_length=250)
    meal_instruction: str = Field(default="", max_length=250)
    medicine_type: str = Field(default="", max_length=60)
    dosage: str = Field(default="", max_length=120)
    duration: str = Field(default="", max_length=120)
    special_instruction: str = Field(default="", max_length=250)


class RecordReview(BaseModel):
    recorded_on: date
    lines: list[ReviewedLine] = Field(min_length=1, max_length=100)
    verified_against_original: Literal[True]
    doctor: str = Field(default="", max_length=120)


class PrescriptionReview(RecordReview):
    confirmation_id: str = Field(pattern=r"^[0-9a-f-]{36}$")
    expected_revision: int = Field(ge=0)
    approved_schedules: list[dict] = Field(max_length=100)


class ExtractedText(BaseModel):
    text: str = Field(min_length=1, max_length=12_000, pattern=r"\S")
    truncated: bool = False
