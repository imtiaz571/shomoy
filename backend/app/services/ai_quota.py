import os
from datetime import datetime, timezone
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from ..core.database import app_state
from ..processing.prescription_handwriting import GOOGLE_VISION


def reserve_cloud_ai_request(model):
    configured = os.getenv("SOMOY_CLOUD_AI_DAILY_LIMIT", "0").strip()
    limit = (int(configured) if configured.isdigit() else 0) or (200 if os.getenv("VERCEL_ENV") == "production" else 5)
    day = datetime.now(timezone.utc).date().isoformat()
    usage = app_state.db.ocr_usage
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
