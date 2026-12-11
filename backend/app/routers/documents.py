from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool
from typing import Literal

from ..core.config import DOCUMENT_BLOCK_BYTES
from ..core.database import app_state
from ..core.dependencies import owned_profile, visible_profile
from ..processing.prescription_handwriting import CLOUD_HANDWRITING_PROVIDERS, GOOGLE_GEMINI, HandwritingCrop, HandwritingUnavailable, IMAGE_TYPES, InvalidHandwritingImage, handwriting_model, read_document_with_gemini, read_prescription_image
from ..processing.prescription_parser import suggested_prescription_rows
from ..processing.report_parser import suggested_report_rows
from ..safety.confirmation_gate import CONFIRMED, EXTRACTED, PENDING_REVIEW, review_status
from ..schemas.document import DocumentRename, ExtractedText, PrescriptionReview, RecordReview, ReviewedLine
from ..services.ai_quota import reserve_cloud_ai_request
from ..services.calendar_sync import queue_calendar_sync
from ..services.document_service import can_read_document
from ..services.document_storage import DocumentKeyError, document_thumbnail, image_size, open_document, stored_document
from ..services.medicine_schedule import clock_now, proposed_schedule, source_version
from ..services.prescription_service import analyze_prescription_line
from ..services.profile_service import profile_routine
from ..services.report_analysis import analyze_line


router = APIRouter()


@router.post("/api/profiles/{profile_id}/reports", status_code=201)
async def upload_report(request: Request, filename: str, kind: Literal["report", "prescription"] = "report",
                        profile=Depends(owned_profile),
                        category: Literal["blood", "xray", "mri", "ct", "diagnostic", "discharge", "other"] | None = None):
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
    record_id = ObjectId()
    try:
        document = stored_document(bytes(data), record_id)
        thumbnail = await run_in_threadpool(document_thumbnail, data) if mime in IMAGE_TYPES else None
        if thumbnail:
            document["thumbnail"] = stored_document(thumbnail, f"{record_id}:thumbnail")
            document["thumbnail_size"] = image_size(thumbnail)
    except DocumentKeyError as error:
        raise HTTPException(503, "Secure document storage is unavailable.") from error
    result = await run_in_threadpool(app_state.db.reports.insert_one, {
        "_id": record_id, "profile_id": profile["_id"], "user_id": profile["user_id"], "filename": filename,
        "content_type": mime, "kind": kind, **document, "status": PENDING_REVIEW,
        **({"category": category} if category and kind == "report" else {}),
    })
    return {"id": str(result.inserted_id), "filename": filename, "content_type": mime,
            "handwriting_available": can_read_document(kind, mime, handwriting_model())}


@router.get("/api/profiles/{profile_id}/reports/{report_id}")
def download_report(report_id: str, offset: int | None = Query(default=None, ge=0), profile=Depends(visible_profile)):
    record = None
    if ObjectId.is_valid(report_id):
        record = app_state.db.reports.find_one({"_id": ObjectId(report_id), "profile_id": profile["_id"],
                                               "user_id": profile["user_id"]})
    if record is None or (profile.get("access") == "viewer" and review_status(record) != CONFIRMED):
        raise HTTPException(404, "Report not found.")
    try:
        content = open_document(record, ObjectId(report_id))
    except DocumentKeyError as error:
        raise HTTPException(503, "The original document is unavailable.") from error
    if offset is not None:
        content = content[offset:offset + DOCUMENT_BLOCK_BYTES]
    return Response(content, media_type=record["content_type"],
                    headers={"Content-Disposition": "attachment", "Cache-Control": "no-store"})


@router.delete("/api/profiles/{profile_id}/reports/{report_id}")
def delete_report(report_id: str, profile=Depends(owned_profile), background_tasks: BackgroundTasks = None):
    """Permanently removes a report or prescription with the schedules, dose logs and
    supply counts that came from it."""
    db = app_state.db
    record_id = ObjectId(report_id) if ObjectId.is_valid(report_id) else None
    scope = {"profile_id": profile["_id"], "user_id": profile["user_id"]}
    if not db.reports.delete_one({"_id": record_id, **scope}).deleted_count:
        raise HTTPException(404, "Report not found.")
    removed_plans = db.medicine_plans.delete_many({**scope, "report_id": record_id}).deleted_count
    db.dose_logs.delete_many({**scope, "prescription_id": report_id})
    db.medicine_supplies.delete_many({**scope, "prescription_id": report_id})
    if removed_plans:
        queue_calendar_sync(profile, background_tasks)
    return {"removed": True}


@router.patch("/api/profiles/{profile_id}/reports/{report_id}")
def rename_report(report_id: str, data: DocumentRename, profile=Depends(owned_profile)):
    name = data.filename.strip()
    if not name or len(name) > 255 or any(ord(ch) < 32 or ord(ch) == 127 for ch in name):
        raise HTTPException(422, "Enter a name up to 255 characters.")
    record_id = ObjectId(report_id) if ObjectId.is_valid(report_id) else None
    result = app_state.db.reports.update_one(
        {"_id": record_id, "profile_id": profile["_id"], "user_id": profile["user_id"]},
        {"$set": {"filename": name}})
    if not result.matched_count:
        raise HTTPException(404, "Report not found.")
    return {"id": report_id, "filename": name}


@router.get("/api/profiles/{profile_id}/reports/{report_id}/thumbnail")
def get_thumbnail(report_id: str, profile=Depends(visible_profile)):
    record_id = ObjectId(report_id) if ObjectId.is_valid(report_id) else None
    record = app_state.db.reports.find_one({"_id": record_id, "profile_id": profile["_id"], "user_id": profile["user_id"]},
                                          {"thumbnail": 1, "status": 1, "review": 1})
    if not record or not record.get("thumbnail") or (profile.get("access") == "viewer" and review_status(record) != CONFIRMED):
        raise HTTPException(404, "Preview unavailable.")
    try:
        content = open_document(record["thumbnail"], f"{record_id}:thumbnail")
    except DocumentKeyError as error:
        raise HTTPException(503, "Preview unavailable.") from error
    return Response(content, media_type="image/jpeg")


@router.put("/api/profiles/{profile_id}/reports/{report_id}/thumbnail")
async def save_pdf_thumbnail(report_id: str, request: Request, profile=Depends(owned_profile)):
    record_id = ObjectId(report_id) if ObjectId.is_valid(report_id) else None
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 512 * 1024:
            raise HTTPException(413, "The PDF preview is too large.")
        data.extend(chunk)
    thumbnail = await run_in_threadpool(document_thumbnail, data)
    if not thumbnail:
        raise HTTPException(422, "Choose a valid PDF preview image.")
    try:
        stored = stored_document(thumbnail, f"{record_id}:thumbnail")
    except DocumentKeyError as error:
        raise HTTPException(503, "Secure document storage is unavailable.") from error
    result = await run_in_threadpool(app_state.db.reports.update_one, {
        "_id": record_id, "profile_id": profile["_id"], "user_id": profile["user_id"], "content_type": "application/pdf",
        "thumbnail": {"$exists": False},
    }, {"$set": {"thumbnail": stored, "thumbnail_size": image_size(thumbnail)}})
    if not result.matched_count:
        raise HTTPException(404, "No PDF is awaiting a preview.")
    return {"saved": True}


def prescription_confirmation(report_id, profile):
    scope = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"], "kind": "prescription"}
    record = app_state.db.reports.find_one(scope, {"review": 1, "review_revision": 1})
    if record is None:
        raise HTTPException(404, "Prescription not found.")
    return scope, record


def confirmation_schedules(lines, profile, start):
    routine = profile_routine(profile)
    schedules = []
    for index, line in enumerate(lines):
        proposal = proposed_schedule(line, routine, start)
        if (proposal.get("requires_special_schedule") or not proposal["ends_on"] or not proposal["doses"]
                or not (line["dosage"].strip() or (line["value"].strip() and proposal["quantities"]))):
            continue
        schedules.append({"line_index": index, "label": line["label"], "starts_on": start.isoformat(),
                          "ends_on": proposal["ends_on"], "doses": proposal["doses"],
                          "meal_basis": proposal["meal_basis"]})
    return schedules


@router.post("/api/profiles/{profile_id}/reports/{report_id}/schedule-preview")
def preview_confirmed_schedules(report_id: str, lines: list[ReviewedLine], profile=Depends(owned_profile)):
    if not 1 <= len(lines) <= 100:
        raise HTTPException(422, "Add between 1 and 100 prescription rows.")
    _, record = prescription_confirmation(report_id, profile)
    return {"revision": record.get("review_revision", 0),
            "schedules": confirmation_schedules([line.model_dump() for line in lines], profile, clock_now().date())}


@router.post("/api/profiles/{profile_id}/reports/{report_id}/confirm-prescription")
def confirm_prescription(report_id: str, data: PrescriptionReview, profile=Depends(owned_profile),
                         background_tasks: BackgroundTasks = None):
    scope, record = prescription_confirmation(report_id, profile)
    review = data.model_dump(mode="json", exclude={"verified_against_original", "expected_revision", "approved_schedules"})
    if (record.get("review") or {}).get("confirmation_id") == data.confirmation_id:
        if record["review"] != review:
            raise HTTPException(409, "This confirmation was already saved. Reopen the prescription to edit it.")
        queue_calendar_sync(profile, background_tasks)
        return {"confirmed": True}
    revision = record.get("review_revision", 0)
    if revision != data.expected_revision:
        raise HTTPException(409, "Someone updated this prescription. Reopen it to review the current details.")
    now = clock_now()
    schedules = confirmation_schedules(review["lines"], profile, now.date())
    if schedules != data.approved_schedules:
        raise HTTPException(409, "The schedule preview changed. Review the updated times before selecting Done.")

    # Plans are invisible until the matching prescription revision is confirmed.
    plans = app_state.db.medicine_plans
    for schedule in schedules:
        index = schedule["line_index"]
        source = {"profile_id": scope["profile_id"], "user_id": scope["user_id"], "report_id": scope["_id"],
                  "line_index": index, "source_version": source_version(review, index, revision + 1)}
        plan = {**source, "source_label": schedule["label"], "starts_on": schedule["starts_on"],
                "ends_on": schedule["ends_on"], "times": [dose["at"] for dose in schedule["doses"]],
                "dose_attributes": schedule["doses"], "supply_total": None, "refill_at": 3,
                "enabled": True, "revision": 0, "history": [{"action": "created", "at": now.isoformat()}]}
        if schedule["meal_basis"]:
            plan.update(meal_basis=schedule["meal_basis"], routine_from=schedule["starts_on"])
        try:
            plans.update_one(source, {"$setOnInsert": plan}, upsert=True)
        except DuplicateKeyError:
            if not plans.find_one(source, {"_id": 1}):
                raise
    scope["review_revision"] = record.get("review_revision", {"$exists": False})
    result = app_state.db.reports.update_one(scope, {"$set": {"status": CONFIRMED, "review": review},
                                                    "$inc": {"review_revision": 1}, "$unset": {"extraction": ""}})
    if not result.matched_count:
        if not app_state.db.reports.find_one({**scope, "review_revision": revision + 1, "review": review}):
            for schedule in schedules:
                index = schedule["line_index"]
                plans.delete_one({"report_id": scope["_id"], "profile_id": scope["profile_id"],
                                  "user_id": scope["user_id"], "line_index": index,
                                  "source_version": source_version(review, index, revision + 1)})
            raise HTTPException(409, "Someone updated this prescription. Reopen it to review the current details.")
    queue_calendar_sync(profile, background_tasks)
    return {"confirmed": True}


@router.get("/api/profiles/{profile_id}/reports/{report_id}/extract")
def get_extraction(report_id: str, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"], "status": EXTRACTED}
    record = app_state.db.reports.find_one(query, {"extraction": 1})
    if not record or not record.get("extraction"):
        raise HTTPException(404, "This document has no unverified extraction.")
    return record["extraction"]


@router.post("/api/profiles/{profile_id}/reports/{report_id}/extract")
def save_extraction(report_id: str, data: ExtractedText, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    reports = app_state.db.reports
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


@router.post("/api/profiles/{profile_id}/reports/{report_id}/extract-handwriting")
def extract_handwriting(report_id: str, profile=Depends(owned_profile), crop: HandwritingCrop | None = None):
    reports = app_state.db.reports
    scope = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = reports.find_one(scope, {"status": 1, "review": 1, "content_type": 1, "kind": 1})
    if record is None:
        raise HTTPException(404, "Document not found.")
    kind = record.get("kind", "report")
    if review_status(record) == CONFIRMED:
        raise HTTPException(409, "This prescription has already been reviewed.")
    model = handwriting_model()
    if not model:
        raise HTTPException(503, "Handwriting recognition is unavailable. You can still enter the details manually.")
    mime = record.get("content_type")
    if not can_read_document(kind, mime, model) or (mime == "application/pdf" and crop):
        raise HTTPException(415, "Use a supported document image or a full PDF.")

    # Both the read and the final write require an unconfirmed prescription.
    scope["$or"] = [{"status": {"$in": [PENDING_REVIEW, EXTRACTED]}},
                    {"status": {"$exists": False}, "review": None}]
    source = reports.find_one(scope, {"content": 1, "content_nonce": 1})
    if not source:
        raise HTTPException(409, "This prescription is no longer available for extraction.")
    try:
        image = open_document(source, scope["_id"])
    except DocumentKeyError as error:
        raise HTTPException(503, "The original document is unavailable.") from error
    if not isinstance(image, bytes) or not image or len(image) > DOCUMENT_BLOCK_BYTES:
        raise HTTPException(415, "Use a JPEG or PNG photo up to 4 MB to read handwriting.")
    if model in CLOUD_HANDWRITING_PROVIDERS:
        reserve_cloud_ai_request(model)
    try:
        # Gemini reads everything; there is no fallback to text-only OCR, which cannot read handwriting.
        draft = (read_document_with_gemini(image, mime, kind, crop) if model == GOOGLE_GEMINI
                 else read_prescription_image(image, model, crop))
    except InvalidHandwritingImage:
        raise HTTPException(422, "Use a clear JPEG or PNG photo under 24 megapixels.") from None
    except HandwritingUnavailable:
        raise HTTPException(503, "The document reader could not finish. Try again later or enter the details manually.") from None
    if draft["lines"] or draft.get("text"):
        extraction = {key: draft[key] for key in ("method", "provider", "lines", "recorded_on", "doctor") if key in draft}
        if draft.get("text"):
            extraction["text"] = draft["text"][:4000]
        result = reports.update_one(scope, {"$set": {"status": EXTRACTED, "extraction": extraction}})
        if not result.matched_count:
            raise HTTPException(409, "This prescription is no longer available for extraction.")
    return draft


@router.get("/api/profiles/{profile_id}/reports/{report_id}/analysis")
def report_analysis(report_id: str, profile=Depends(visible_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = app_state.db.reports.find_one(query, {"kind": 1, "status": 1, "review": 1})
    if not record or record.get("kind", "report") != "report":
        raise HTTPException(404, "Report not found.")
    if review_status(record) != CONFIRMED:
        if profile.get("access") == "viewer":
            raise HTTPException(404, "Report not found.")
        raise HTTPException(409, "Check and confirm the report before viewing its analysis.")
    return {"lines": [analyze_line(line) for line in record["review"]["lines"]]}


@router.get("/api/profiles/{profile_id}/reports/{report_id}/prescription")
def prescription_analysis(report_id: str, profile=Depends(owned_profile)):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"]}
    record = app_state.db.reports.find_one(query, {"kind": 1, "status": 1, "review": 1})
    if not record or record.get("kind") != "prescription":
        raise HTTPException(404, "Prescription not found.")
    if review_status(record) != CONFIRMED:
        raise HTTPException(409, "Check and confirm the prescription before viewing its schedule.")
    return {
        "recorded_on": str(record["review"]["recorded_on"]),
        "lines": [analyze_prescription_line(line) for line in record["review"]["lines"]],
    }


@router.post("/api/profiles/{profile_id}/reports/{report_id}/confirm")
def confirm_record(report_id: str, review: RecordReview, profile=Depends(owned_profile),
                   background_tasks: BackgroundTasks = None):
    query = {"_id": ObjectId(report_id) if ObjectId.is_valid(report_id) else None,
             "profile_id": profile["_id"], "user_id": profile["user_id"],
             "$or": [{"status": {"$in": [PENDING_REVIEW, EXTRACTED, CONFIRMED]}},
                     {"status": {"$exists": False}}]}
    needs_prescription = any(not line.value.strip() for line in review.lines)
    if needs_prescription:
        query["kind"] = "prescription"
    updated = app_state.db.reports.update_one(query, {"$set": {
        "review": review.model_dump(mode="json", exclude={"verified_against_original"}),
        "status": CONFIRMED,
    }, "$unset": {"extraction": ""}, "$inc": {"review_revision": 1}})
    if not updated.matched_count:
        if needs_prescription:
            raise HTTPException(422, "Every report row needs a result before confirmation.")
        raise HTTPException(404, "Record not found.")
    queue_calendar_sync(profile, background_tasks)
    return {"confirmed": True}
