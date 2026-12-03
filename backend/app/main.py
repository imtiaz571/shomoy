import os
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from fastapi import Request, Response
from starlette.concurrency import run_in_threadpool

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError

from .processing.prescription_parser import suggested_prescription_rows
from .processing.report_parser import suggested_report_rows
from .safety.confirmation_gate import CONFIRMED, EXTRACTED, PENDING_REVIEW, review_status
from .safety.range_checker import printed_range_status
from .schemas.medicine import DoseLogRequest, SupplyUpdateRequest
from .services.medicine_service import (
    build_medicine_dashboard,
    find_owned_prescription,
    record_dose_log,
    upsert_medicine_supply,
    validate_confirmed_medicine,
)
from .services.prescription_service import analyze_prescription_line
from .services.report_analysis import analyze_line
from .utils.time_utils import dhaka_today

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
hasher = PasswordHasher()
DOCUMENT_BLOCK_BYTES = 4 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    secret = os.getenv("JWT_SECRET", "")
    if len(secret) < 32 or not os.getenv("MONGODB_URI"):
        raise RuntimeError("Configure MONGODB_URI and a JWT_SECRET of at least 32 characters")
    with MongoClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=8000) as client:
        db = client[os.getenv("MONGODB_DB", "somoy")]
        db.users.create_index("email", unique=True)
        db.profiles.create_index("user_id")
        db.reports.create_index([("user_id", 1), ("profile_id", 1)])
        db.dose_logs.create_index([("user_id", 1), ("profile_id", 1), ("date", 1)])
        db.medicine_supplies.create_index([("user_id", 1), ("profile_id", 1)])
        app.state.db = db
        app.state.secret = secret
        yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin for value in os.getenv("SOMOY_FRONTEND_ORIGINS", "").split(",")
                   if (origin := value.strip().rstrip("/"))],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health", include_in_schema=False)
def health():
    return {"status": "ok"}


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class Registration(Credentials):
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=256)


class Member(BaseModel):
    name: str = Field(min_length=1, max_length=120)


def clean_name(value):
    if not value.strip():
        raise HTTPException(422, "Enter a name.")
    return value.strip()


def session(user):
    uid = str(user["_id"])
    token = jwt.encode({"sub": uid, "exp": datetime.now(timezone.utc) + timedelta(hours=12)},
                       app.state.secret, algorithm="HS256")
    return {"access_token": token, "user": {"id": uid, "name": user["name"]}}


def owner(auth: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    try:
        return jwt.decode(auth.credentials, app.state.secret, algorithms=["HS256"],
                          options={"require": ["sub", "exp"]})["sub"]
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Please sign in again.")


@app.post("/api/auth/register", status_code=201)
def register(data: Registration):
    user = {"name": clean_name(data.name), "email": data.email.strip().lower(),
            "password_hash": hasher.hash(data.password)}
    try:
        app.state.db.users.insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(409, "This email is already registered.")
    return session(user)


@app.post("/api/auth/login")
def login(data: Credentials):
    user = app.state.db.users.find_one({"email": data.email.strip().lower()})
    if user:
        try:
            hasher.verify(user["password_hash"], data.password)
            return session(user)
        except VerifyMismatchError:
            pass
    raise HTTPException(401, "Incorrect email or password.")


@app.get("/api/profiles")
def profiles(uid: str = Depends(owner)):
    return [{"id": str(p["_id"]), "name": p["name"]}
            for p in app.state.db.profiles.find({"user_id": uid}, {"name": 1})]


@app.post("/api/profiles", status_code=201)
def create_profile(data: Member, uid: str = Depends(owner)):
    name = clean_name(data.name)
    result = app.state.db.profiles.insert_one({"user_id": uid, "name": name})
    return {"id": str(result.inserted_id), "name": name}


def owned_profile(profile_id: str, uid: str = Depends(owner)):
    profile = None
    if ObjectId.is_valid(profile_id):
        profile = app.state.db.profiles.find_one({"_id": ObjectId(profile_id), "user_id": uid})
    if profile is None:
        raise HTTPException(404, "Family member not found.")
    return profile


@app.get("/api/profiles/{profile_id}")
def profile_details(profile=Depends(owned_profile)):
    records = app.state.db.reports.find(
        {"profile_id": profile["_id"], "user_id": profile["user_id"]},
        {"filename": 1, "kind": 1, "review": 1, "status": 1, "content_type": 1},
    ).sort("_id", -1)
    reports = []
    for record in records:
        status = review_status(record)
        kind = record.get("kind", "report")
        review = record.get("review") if status == CONFIRMED else None
        if review and kind == "report":
            review = {**review, "lines": [
                {**line, "range_status": printed_range_status(line["value"], line.get("detail", ""))}
                for line in review["lines"]
            ]}
        reports.append({
            "id": str(record["_id"]), "filename": record["filename"],
            "kind": kind, "status": status, "review": review,
            "content_type": record.get("content_type"),
        })
    return {"name": profile["name"], "reports": reports}


@app.post("/api/profiles/{profile_id}/reports", status_code=201)
async def upload_report(request: Request, filename: str, kind: Literal["report", "prescription"] = "report", profile=Depends(owned_profile)):
    if not filename.strip() or len(filename) > 255:
        raise HTTPException(422, "Choose a file with a valid name.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > DOCUMENT_BLOCK_BYTES:
            raise HTTPException(413, "Choose a file up to 4 MB.")
        data.extend(chunk)
    formats = {b"%PDF-": "application/pdf", b"\x89PNG\r\n\x1a\n": "image/png", b"\xff\xd8\xff": "image/jpeg"}
    mime = next((value for signature, value in formats.items() if data.startswith(signature)), None)
    if not mime:
        raise HTTPException(415, "Choose a PDF, JPEG or PNG report.")
    result = await run_in_threadpool(app.state.db.reports.insert_one, {
        "profile_id": profile["_id"], "user_id": profile["user_id"], "filename": filename,
        "content_type": mime, "kind": kind, "content": bytes(data), "status": PENDING_REVIEW,
    })
    return {"id": str(result.inserted_id), "filename": filename}


@app.get("/api/profiles/{profile_id}/reports/{report_id}")
def download_report(report_id: str, offset: int | None = Query(default=None, ge=0), profile=Depends(owned_profile)):
    record = None
    if ObjectId.is_valid(report_id):
        record = app.state.db.reports.find_one({"_id": ObjectId(report_id), "profile_id": profile["_id"],
                                               "user_id": profile["user_id"]})
    if record is None:
        raise HTTPException(404, "Report not found.")
    content = record["content"]
    if offset is not None:
        content = content[offset:offset + DOCUMENT_BLOCK_BYTES]
    return Response(content, media_type=record["content_type"],
                    headers={"Content-Disposition": "attachment", "Cache-Control": "no-store"})


class ReviewedLine(BaseModel):
    label: str = Field(min_length=1, max_length=160, pattern=r"\S")
    value: str = Field(min_length=1, max_length=250, pattern=r"\S")
    detail: str = Field(default="", max_length=250)


class RecordReview(BaseModel):
    recorded_on: date
    lines: list[ReviewedLine] = Field(min_length=1, max_length=100)
    verified_against_original: Literal[True]


class ExtractedText(BaseModel):
    text: str = Field(min_length=1, max_length=12_000, pattern=r"\S")
    truncated: bool = False


@app.get("/api/profiles/{profile_id}/reports/{report_id}/extract")
def get_extraction(report_id: str, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"], "status": EXTRACTED}
    record = app.state.db.reports.find_one(query, {"extraction": 1})
    if not record or not record.get("extraction"):
        raise HTTPException(404, "This document has no unverified extraction.")
    return record["extraction"]


@app.post("/api/profiles/{profile_id}/reports/{report_id}/extract")
def save_extraction(report_id: str, data: ExtractedText, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    reports = app.state.db.reports
    record = reports.find_one(query, {"kind": 1, "status": 1, "review": 1, "content_type": 1})
    if record is None:
        raise HTTPException(404, "Record not found.")
    supported = {"image/png", "image/jpeg", "application/pdf"}
    if record.get("content_type") not in supported:
        raise HTTPException(415, "Text extraction is unavailable for this file type.")
    text = data.text.strip()
    parser = suggested_prescription_rows if record.get("kind") == "prescription" else suggested_report_rows
    draft = {"text": text, "truncated": data.truncated, "lines": parser(text)}
    query["$or"] = [{"status": {"$in": [PENDING_REVIEW, EXTRACTED]}},
                    {"status": {"$exists": False}, "review": None}]
    result = reports.update_one(query, {"$set": {"status": EXTRACTED, "extraction": draft}})
    if not result.matched_count:
        raise HTTPException(409, "This document has already been reviewed.")
    return draft


@app.get("/api/profiles/{profile_id}/reports/{report_id}/analysis")
def report_analysis(report_id: str, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = app.state.db.reports.find_one(query, {"kind": 1, "status": 1, "review": 1})
    if not record or record.get("kind", "report") != "report":
        raise HTTPException(404, "Report not found.")
    if review_status(record) != CONFIRMED:
        raise HTTPException(409, "Check and confirm the report before viewing its analysis.")
    return {"lines": [analyze_line(line) for line in record["review"]["lines"]]}


@app.get("/api/profiles/{profile_id}/reports/{report_id}/prescription")
def prescription_analysis(report_id: str, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = app.state.db.reports.find_one(query, {"kind": 1, "status": 1, "review": 1})
    if not record or record.get("kind") != "prescription":
        raise HTTPException(404, "Prescription not found.")
    if review_status(record) != CONFIRMED:
        raise HTTPException(409, "Check and confirm the prescription before viewing its schedule.")
    return {
        "recorded_on": str(record["review"]["recorded_on"]),
        "lines": [analyze_prescription_line(line) for line in record["review"]["lines"]],
    }


@app.get("/api/profiles/{profile_id}/medicines")
def medicine_schedule(profile=Depends(owned_profile), day: Annotated[date | None, Query()] = None):
    active_date = day.isoformat() if day else dhaka_today()
    db = app.state.db
    base_filter = {"profile_id": profile["_id"], "user_id": profile["user_id"]}
    records = list(db.reports.find(
        {**base_filter, "kind": "prescription"},
        {"filename": 1, "kind": 1, "review": 1, "status": 1},
    ))
    dose_logs = list(db.dose_logs.find({**base_filter, "date": active_date}))
    supplies = list(db.medicine_supplies.find(base_filter))
    return build_medicine_dashboard(records, dose_logs, supplies, target_date=active_date)


@app.post("/api/profiles/{profile_id}/medicines/dose")
def log_medicine_dose(payload: DoseLogRequest, profile=Depends(owned_profile)):
    db = app.state.db
    record = find_owned_prescription(db, profile, payload.prescription_id)
    record, line = validate_confirmed_medicine(record, payload.label)
    active_date = payload.day.isoformat() if payload.day else dhaka_today()
    return record_dose_log(db, profile, record, line, payload.slot, payload.status, target_date=active_date)


@app.post("/api/profiles/{profile_id}/medicines/supply")
def update_medicine_supply(payload: SupplyUpdateRequest, profile=Depends(owned_profile)):
    db = app.state.db
    record = find_owned_prescription(db, profile, payload.prescription_id)
    record, line = validate_confirmed_medicine(record, payload.label)
    return upsert_medicine_supply(
        db,
        profile,
        record,
        line,
        payload.remaining_units,
        payload.refill_threshold,
        payload.unit_label,
    )


@app.post("/api/profiles/{profile_id}/reports/{report_id}/confirm")
def confirm_record(report_id: str, review: RecordReview, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"],
             "$or": [{"status": {"$in": [PENDING_REVIEW, EXTRACTED, CONFIRMED]}},
                     {"status": {"$exists": False}}]}
    updated = app.state.db.reports.update_one(query, {"$set": {
        "review": review.model_dump(mode="json", exclude={"verified_against_original"}),
        "status": CONFIRMED,
    }, "$unset": {"extraction": ""}})
    if not updated.matched_count:
        raise HTTPException(404, "Record not found.")
    return {"confirmed": True}
