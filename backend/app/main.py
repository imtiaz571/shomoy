import os
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from fastapi import Request, Response
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders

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
from .processing.prescription_handwriting import (
    CLOUD_HANDWRITING_PROVIDERS, GOOGLE_GEMINI, GOOGLE_VISION, IMAGE_TYPES, HandwritingCrop,
    HandwritingUnavailable, InvalidHandwritingImage, gemini_key, handwriting_model,
    read_prescription_image,
)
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
from .safety.ai_guardrails import CARE_REQUEST
from .services.ai_service import answer_records, route_record_question
from .services.timeline_service import build_timeline
from .schemas.ai import AssistantQuestion
from .services.medicine_schedule import (DoseLog, ScheduleForm, Supply, adherence, clock_now, doses_remaining,
                                         recorded_taken, slots, source_version)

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
        db.profiles.create_index("viewers")
        db.reports.create_index([("user_id", 1), ("profile_id", 1)])
        db.dose_logs.create_index([("user_id", 1), ("profile_id", 1), ("date", 1)])
        db.medicine_supplies.create_index([("user_id", 1), ("profile_id", 1)])
        db.medicine_plans.create_index([("user_id", 1), ("profile_id", 1)])
        db.medicine_plans.create_index(
            [("profile_id", 1), ("report_id", 1), ("line_index", 1), ("source_version", 1)],
            unique=True, partialFilterExpression={"enabled": True}, name="one_active_plan_per_verified_line",
        )
        app.state.db = db
        app.state.secret = secret
        yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin for value in os.getenv("SOMOY_FRONTEND_ORIGINS", "").split(",")
                   if (origin := value.strip().rstrip("/"))],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


class PrivateAPIResponses:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        async def send_private(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "private, no-store"
            await send(message)

        await self.app(scope, receive, send_private)


app.add_middleware(PrivateAPIResponses)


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
    relationship: str = Field(default="", max_length=60)
    date_of_birth: date | None = None
    gender: str = Field(default="", max_length=60)


class ProfileShare(BaseModel):
    account_id: str = Field(pattern=r"^[a-fA-F0-9]{24}$")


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


ACTIVE_PROFILE = {"archived_at": {"$exists": False}}
PROFILE_FIELDS = {"name": 1, "user_id": 1, "relationship": 1, "date_of_birth": 1, "gender": 1}


def member_fields(data):
    if data.date_of_birth and data.date_of_birth > clock_now().date():
        raise HTTPException(422, "Choose a date of birth in the past or today.")
    return {"name": clean_name(data.name), "relationship": data.relationship.strip(),
            "date_of_birth": data.date_of_birth.isoformat() if data.date_of_birth else None,
            "gender": data.gender.strip()}


def member_view(profile, uid):
    return {"id": str(profile["_id"]), "name": profile["name"],
            "relationship": profile.get("relationship", ""), "date_of_birth": profile.get("date_of_birth"),
            "gender": profile.get("gender", ""), "access": "owner" if profile["user_id"] == uid else "viewer"}


@app.get("/api/account")
def account(uid: str = Depends(owner)):
    return {"id": uid}


@app.get("/api/profiles")
def profiles(archived: bool = False, uid: str = Depends(owner)):
    scope = ({"user_id": uid, "archived_at": {"$exists": True}} if archived else
             {**ACTIVE_PROFILE, "$or": [{"user_id": uid}, {"viewers": uid}]})
    return [member_view(profile, uid) for profile in app.state.db.profiles.find(scope, PROFILE_FIELDS)]


@app.post("/api/profiles", status_code=201)
def create_profile(data: Member, uid: str = Depends(owner)):
    profile = {"user_id": uid, **member_fields(data)}
    result = app.state.db.profiles.insert_one(profile)
    return member_view({**profile, "_id": result.inserted_id}, uid)


def find_profile(profile_id, scope):
    profile = None
    if ObjectId.is_valid(profile_id):
        profile = app.state.db.profiles.find_one({"_id": ObjectId(profile_id), **scope})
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
    result = app.state.db.profiles.update_one(scope, update)
    if not result.matched_count:
        raise HTTPException(404, "Family member not found.")


@app.put("/api/profiles/{profile_id}")
def edit_profile(data: Member, profile=Depends(owned_profile)):
    fields = member_fields(data)
    update_member(owned_active_filter(profile), {"$set": fields})
    return member_view({**profile, **fields}, profile["user_id"])


@app.delete("/api/profiles/{profile_id}")
def remove_profile(profile=Depends(owned_profile)):
    update_member(owned_active_filter(profile), {"$set": {"archived_at": clock_now().isoformat(), "viewers": []}})
    return {"removed": True}


@app.post("/api/profiles/{profile_id}/restore")
def restore_profile(profile_id: str, uid: str = Depends(owner)):
    profile = find_profile(profile_id, {"user_id": uid, "archived_at": {"$exists": True}})
    update_member({"_id": profile["_id"], "user_id": uid, "archived_at": {"$exists": True}},
                  {"$unset": {"archived_at": ""}, "$set": {"viewers": []}})
    return {"restored": True}


@app.get("/api/profiles/{profile_id}/viewers")
def list_profile_viewers(profile=Depends(owned_profile)):
    ids = [ObjectId(uid) for uid in profile.get("viewers", []) if ObjectId.is_valid(uid)]
    return [{"account_id": str(user["_id"]), "name": user["name"]}
            for user in app.state.db.users.find({"_id": {"$in": ids}}, {"name": 1})]


@app.post("/api/profiles/{profile_id}/viewers")
def grant_profile_viewer(data: ProfileShare, profile=Depends(owned_profile)):
    target = ObjectId(data.account_id)
    if str(target) == profile["user_id"]:
        raise HTTPException(422, "The owner already has access.")
    if not app.state.db.users.find_one({"_id": target}, {"_id": 1}):
        raise HTTPException(404, "Check the SOMOY account ID and try again.")
    scope = {**owned_active_filter(profile), "$or": [{"viewers": str(target)}, {"viewers.24": {"$exists": False}}]}
    result = app.state.db.profiles.update_one(scope, {"$addToSet": {"viewers": str(target)}})
    if not result.matched_count:
        raise HTTPException(409, "This profile is unavailable or already has 25 viewers.")
    return {"granted": True}


@app.delete("/api/profiles/{profile_id}/viewers/{account_id}")
def revoke_profile_viewer(account_id: str, profile=Depends(owned_profile)):
    if not ObjectId.is_valid(account_id):
        raise HTTPException(404, "Account not found.")
    update_member(owned_active_filter(profile), {"$pull": {"viewers": str(ObjectId(account_id))}})
    return {"revoked": True}


@app.get("/api/profiles/{profile_id}")
def profile_details(profile=Depends(visible_profile), record_id: str | None = None):
    scope = {"profile_id": profile["_id"], "user_id": profile["user_id"]}
    if record_id is not None:
        scope["_id"] = ObjectId(record_id) if ObjectId.is_valid(record_id) else None
    records = app.state.db.reports.find(
        scope,
        {"filename": 1, "kind": 1, "review": 1, "status": 1, "content_type": 1},
    ).sort("_id", -1)
    reports = []
    for record in records:
        status = review_status(record)
        if profile.get("access") == "viewer" and status != CONFIRMED:
            continue
        kind = record.get("kind", "report")
        review = record.get("review") if status == CONFIRMED else None
        if review and kind == "report":
            review = {**review, "lines": [
                {**line, "range_status": printed_range_status(line["value"], line.get("detail", ""))}
                for line in review["lines"]
            ]}
        handwriting = handwriting_model() if (
            record_id is not None and profile.get("access") == "owner"
            and kind == "prescription" and status != CONFIRMED and record.get("content_type") in IMAGE_TYPES
        ) else None
        reports.append({
            "id": str(record["_id"]), "filename": record["filename"],
            "kind": kind, "status": status, "review": review,
            "content_type": record.get("content_type"),
            "handwriting_available": bool(handwriting),
            "handwriting_provider": CLOUD_HANDWRITING_PROVIDERS.get(handwriting),
        })
    data = member_view(profile, profile["user_id"])
    return {**data, "access": profile.get("access", "owner"), "reports": reports}


@app.get("/api/profiles/{profile_id}/timeline")
def profile_timeline(profile=Depends(visible_profile)):
    records = app.state.db.reports.find(
        {"profile_id": profile["_id"], "user_id": profile["user_id"],
         "$or": [{"status": CONFIRMED}, {"status": {"$exists": False}}]},
        {"filename": 1, "kind": 1, "review": 1, "status": 1},
    )
    return build_timeline(records)


@app.post("/api/profiles/{profile_id}/assistant")
def ask_assistant(data: AssistantQuestion, profile=Depends(visible_profile)):
    records = list(app.state.db.reports.find(
        {"profile_id": profile["_id"], "user_id": profile["user_id"],
         "$or": [{"status": CONFIRMED}, {"status": {"$exists": False}}]},
        {"kind": 1, "review": 1, "status": 1},
    ).sort([("review.recorded_on", -1), ("_id", -1)]))
    route = None
    if profile.get("access") == "owner" and gemini_key() and not CARE_REQUEST.search(data.question):
        try:
            reserve_cloud_ai_request(GOOGLE_GEMINI)
        except HTTPException as error:
            if error.status_code != 429:
                raise
        else:
            route = route_record_question(data.question, data.language, records)
    reply = answer_records(data.question, data.language, records, route)
    return {**reply, "provider": "Google Gemini"} if route else reply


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
def download_report(report_id: str, offset: int | None = Query(default=None, ge=0), profile=Depends(visible_profile)):
    record = None
    if ObjectId.is_valid(report_id):
        record = app.state.db.reports.find_one({"_id": ObjectId(report_id), "profile_id": profile["_id"],
                                               "user_id": profile["user_id"]})
    if record is None or (profile.get("access") == "viewer" and review_status(record) != CONFIRMED):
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
    meal_instruction: str = Field(default="", max_length=250)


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
    if record.get("content_type") not in {"image/png", "image/jpeg", "application/pdf"}:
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


def reserve_cloud_ai_request(model):
    limit = 25 if os.getenv("VERCEL_ENV") == "production" else 5
    day = datetime.now(timezone.utc).date().isoformat()
    usage = app.state.db.ocr_usage
    provider = "google-vision" if model == GOOGLE_VISION else model
    scope = {"_id": f"{provider}:{day}", "count": {"$lt": limit}}
    increment = {"$inc": {"count": 1}}
    try:
        result = usage.update_one(scope, increment, upsert=True)
    except DuplicateKeyError:
        # A competing request created the day, or its quota has already been used.
        result = usage.update_one(scope, increment)
    if not result.matched_count and result.upserted_id is None:
        raise HTTPException(429, "Today's handwriting limit has been reached. Try again tomorrow or enter the details manually.")


@app.post("/api/profiles/{profile_id}/reports/{report_id}/extract-handwriting")
def extract_handwriting(report_id: str, profile=Depends(owned_profile), crop: HandwritingCrop | None = None):
    reports = app.state.db.reports
    scope = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"], "kind": "prescription"}
    record = reports.find_one(scope, {"status": 1, "review": 1, "content_type": 1})
    if record is None:
        raise HTTPException(404, "Prescription not found.")
    if record.get("content_type") not in IMAGE_TYPES:
        raise HTTPException(415, "Use a JPEG or PNG photo to read handwriting.")
    if review_status(record) == CONFIRMED:
        raise HTTPException(409, "This prescription has already been reviewed.")
    model = handwriting_model()
    if not model:
        raise HTTPException(503, "Handwriting recognition is unavailable. You can still enter the details manually.")

    # Both the read and the final write require an unconfirmed prescription.
    scope["$or"] = [{"status": {"$in": [PENDING_REVIEW, EXTRACTED]}},
                    {"status": {"$exists": False}, "review": None}]
    source = reports.find_one(scope, {"content": 1})
    if not source:
        raise HTTPException(409, "This prescription is no longer available for extraction.")
    image = source.get("content")
    if not isinstance(image, bytes) or not image or len(image) > DOCUMENT_BLOCK_BYTES:
        raise HTTPException(415, "Use a JPEG or PNG photo up to 4 MB to read handwriting.")
    if model in CLOUD_HANDWRITING_PROVIDERS:
        reserve_cloud_ai_request(model)
    try:
        draft = read_prescription_image(image, model, crop)
    except InvalidHandwritingImage:
        raise HTTPException(422, "Use a clear JPEG or PNG photo under 24 megapixels.") from None
    except HandwritingUnavailable:
        raise HTTPException(503, "The handwriting reader could not finish. Try again later or enter the details manually.") from None
    if draft["lines"]:
        extraction = {"method": draft["method"], "lines": draft["lines"]}
        result = reports.update_one(scope, {"$set": {"status": EXTRACTED, "extraction": extraction}})
        if not result.matched_count:
            raise HTTPException(409, "This prescription is no longer available for extraction.")
    return draft


@app.get("/api/profiles/{profile_id}/reports/{report_id}/analysis")
def report_analysis(report_id: str, profile=Depends(visible_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = app.state.db.reports.find_one(query, {"kind": 1, "status": 1, "review": 1})
    if not record or record.get("kind", "report") != "report":
        raise HTTPException(404, "Report not found.")
    if review_status(record) != CONFIRMED:
        if profile.get("access") == "viewer":
            raise HTTPException(404, "Report not found.")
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
    }, "$unset": {"extraction": ""}, "$inc": {"review_revision": 1}})
    if not updated.matched_count:
        raise HTTPException(404, "Record not found.")
    return {"confirmed": True}


def medicine_data(profile):
    scope = {"user_id": profile["user_id"], "profile_id": profile["_id"]}
    records = app.state.db.reports.find(
        {**scope, "kind": "prescription"}, {"review": 1, "status": 1, "review_revision": 1},
    )
    verified = {}
    for record in records:
        if review_status(record) != CONFIRMED:
            continue
        review = record["review"]
        for index, medicine in enumerate(review["lines"]):
            if medicine.get("label") and medicine.get("value"):
                version = source_version(review, index, record.get("review_revision", 0))
                verified[record["_id"], index, version] = {
                    **medicine, "report_id": str(record["_id"]), "line_index": index,
                    "source_version": version, "recorded_on": review["recorded_on"],
                }
    plans = [plan for plan in app.state.db.medicine_plans.find(scope)
             if (plan["report_id"], plan["line_index"], plan["source_version"]) in verified]
    return scope, verified, plans


def refill_due(plan, today):
    remaining = doses_remaining(plan)
    return (plan["enabled"] and plan["starts_on"] <= today <= plan["ends_on"]
            and remaining is not None and remaining <= plan["refill_at"])


@app.get("/api/profiles/{profile_id}/medicine-schedule")
def daily_medicine_schedule(on: date | None = None, profile=Depends(visible_profile)):
    now = clock_now()
    today = now.date().isoformat()
    day = on or now.date()
    _, verified, plans = medicine_data(profile)
    already_scheduled = {(plan["report_id"], plan["line_index"], plan["source_version"]) for plan in plans
                         if plan["enabled"] and plan["ends_on"] >= today}
    return {
        "today": today, "on": day.isoformat(), "timezone": "Asia/Dhaka", "adherence": adherence(plans, now),
        "today_due": sum(dose["status"] == "due" for plan in plans for dose in slots(plan, now.date(), now)),
        "prescription_lines": [medicine for key, medicine in verified.items() if key not in already_scheduled]
        if profile.get("access") != "viewer" else [],
        "plans": [
            {**verified[plan["report_id"], plan["line_index"], plan["source_version"]],
             "id": str(plan["_id"]), "starts_on": plan["starts_on"], "ends_on": plan["ends_on"],
             "active": plan["enabled"] and plan["ends_on"] >= today, "doses": slots(plan, day, now),
             "remaining": doses_remaining(plan), "refill_at": plan["refill_at"],
             "refill_due": refill_due(plan, today)} for plan in plans
            if (plan["enabled"] and plan["ends_on"] >= today) or slots(plan, day, now)
        ],
    }


@app.get("/api/medicine-summary")
def family_medicine_summary(uid: str = Depends(owner)):
    now = clock_now()
    today = now.date().isoformat()
    result = []
    for profile in app.state.db.profiles.find({"user_id": uid, **ACTIVE_PROFILE}, {"user_id": 1}):
        _, _, plans = medicine_data(profile)
        result.append({
            "profile_id": str(profile["_id"]), "today": today,
            "adherence": adherence(plans, now), "refills": sum(refill_due(plan, today) for plan in plans),
            "due_today": sum(dose["status"] == "due" for plan in plans for dose in slots(plan, now.date(), now)),
        })
    return result


@app.post("/api/profiles/{profile_id}/medicine-schedule", status_code=201)
def create_medicine_schedule(data: ScheduleForm, profile=Depends(owned_profile)):
    now = clock_now()
    if data.starts_on < now.date():
        raise HTTPException(422, "Choose today or a future start date in Dhaka time.")
    scope, verified, _ = medicine_data(profile)
    report_id = ObjectId(data.report_id) if ObjectId.is_valid(data.report_id) else None
    key = (report_id, data.line_index, data.source_version)
    if key not in verified:
        raise HTTPException(409, "Review the current confirmed prescription before scheduling this medicine.")
    plans = app.state.db.medicine_plans
    source = {**scope, "report_id": report_id, "line_index": data.line_index, "source_version": data.source_version}
    today = now.date().isoformat()
    plans.update_many({**source, "enabled": True, "ends_on": {"$lt": today}}, {"$set": {"enabled": False}})
    plan = {**source, "times": sorted(data.times), "starts_on": data.starts_on.isoformat(),
            "ends_on": data.ends_on.isoformat(), "supply_total": data.doses_on_hand,
            "refill_at": data.refill_at, "enabled": True, "revision": 0}
    try:
        result = plans.insert_one(plan)
    except DuplicateKeyError:
        existing = plans.find_one({**source, "enabled": True})
        if existing and all(existing.get(field) == plan[field] for field in (
            "times", "starts_on", "ends_on", "supply_total", "refill_at",
        )):
            return {"id": str(existing["_id"])}
        raise HTTPException(409, "Stop the current schedule for this prescription row before adding another.")
    return {"id": str(result.inserted_id)}


def owned_medicine_plan(plan_id, profile):
    scope, _, plans = medicine_data(profile)
    plan = next((item for item in plans if str(item["_id"]) == plan_id), None)
    if plan is None:
        raise HTTPException(404, "No schedule for this confirmed prescription was found.")
    return {**scope, "_id": plan["_id"], "revision": plan["revision"]}, plan


def update_plan(query, update):
    result = app.state.db.medicine_plans.update_one(query, {"$set": update, "$inc": {"revision": 1}})
    if not result.matched_count:
        raise HTTPException(409, "The schedule changed. Refresh it and try again.")
    return {"saved": True}


@app.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/dose")
def log_scheduled_dose(plan_id: str, data: DoseLog, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    now = clock_now()
    if not any(dose["at"] == data.at and dose["status"] != "upcoming" for dose in slots(plan, data.on, now)):
        raise HTTPException(422, "Choose a scheduled dose that is already due.")
    return update_plan(query, {f"dose_log.{data.on.isoformat()}.{data.at}": data.status})


@app.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/supply")
def update_scheduled_supply(plan_id: str, data: Supply, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    if not plan["enabled"] or plan["ends_on"] < clock_now().date().isoformat():
        raise HTTPException(409, "Only an active schedule can track a refill.")
    total = None if data.doses_on_hand is None else data.doses_on_hand + recorded_taken(plan)
    return update_plan(query, {"supply_total": total, "refill_at": data.refill_at})


@app.post("/api/profiles/{profile_id}/medicine-schedule/{plan_id}/stop")
def stop_medicine_schedule(plan_id: str, profile=Depends(owned_profile)):
    query, plan = owned_medicine_plan(plan_id, profile)
    if not plan["enabled"]:
        return {"saved": True}
    return update_plan(query, {"enabled": False, "stopped_at": clock_now().isoformat()})
