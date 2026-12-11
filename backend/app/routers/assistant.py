from fastapi import APIRouter, Depends, HTTPException

from ..core.database import app_state
from ..core.dependencies import visible_profile
from ..processing.prescription_handwriting import gemini_key
from ..safety.confirmation_gate import CONFIRMED
from ..schemas.ai import AssistantQuestion
from ..services.ai_quota import reserve_cloud_ai_request
from ..services.ai_service import answer_records, route_record_question
from ..services.care_guidance import guidance_topic


router = APIRouter()


@router.post("/api/profiles/{profile_id}/assistant")
def ask_assistant(data: AssistantQuestion, profile=Depends(visible_profile)):
    topic = guidance_topic(data.question)
    if topic in {"emergency", "consultation", "care"}:
        return answer_records(data.question, data.language, [])
    records = list(app_state.db.reports.find(
        {"profile_id": profile["_id"], "user_id": profile["user_id"],
         "$or": [{"status": CONFIRMED}, {"status": {"$exists": False}}]},
        {"kind": 1, "review": 1, "status": 1},
    ).sort([("review.recorded_on", -1), ("_id", -1)]))
    route = None
    if topic is None and profile.get("access") == "owner" and gemini_key():
        try:
            reserve_cloud_ai_request("google-gemini-assistant")
        except HTTPException as error:
            if error.status_code != 429:
                raise
        else:
            route = route_record_question(data.question, data.language, records)
    reply = answer_records(data.question, data.language, records, route)
    return {**reply, "provider": "Google Gemini"} if route else reply
