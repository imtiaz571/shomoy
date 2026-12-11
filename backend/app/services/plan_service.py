from fastapi import HTTPException

from ..core.database import app_state
from ..safety.confirmation_gate import CONFIRMED, review_status
from ..services.medicine_schedule import clock_now, doses_remaining, source_version


def medicine_data(profile, all_plans=None, records=None, stored_plans=None):
    """Verified medicines and their current plans. Pass a list as all_plans to also
    receive every stored plan, including stopped and superseded ones."""
    scope = {"user_id": profile["user_id"], "profile_id": profile["_id"]}
    if records is None:
        records = app_state.db.reports.find(
            {**scope, "kind": "prescription"}, {"review": 1, "status": 1, "review_revision": 1},
        )
    verified = {}
    for record in records:
        if review_status(record) != CONFIRMED:
            continue
        review = record["review"]
        for index, medicine in enumerate(review["lines"]):
            if medicine.get("label") and (medicine.get("value") or medicine.get("dosage")):
                version = source_version(review, index, record.get("review_revision", 0))
                verified[record["_id"], index, version] = {
                    **medicine, "report_id": str(record["_id"]), "line_index": index,
                    "source_version": version, "recorded_on": review["recorded_on"],
                }
    plans = []
    for plan in app_state.db.medicine_plans.find(scope) if stored_plans is None else stored_plans:
        if all_plans is not None:
            all_plans.append(plan)
        key = (plan["report_id"], plan["line_index"], plan["source_version"])
        manual = plan.get("manual_confirmation")
        if plan["report_id"] is None and manual and manual.get("verified_times") is True:
            verified[key] = {field: manual[field] for field in ("label", "dosage", "meal_instruction")}
        if key in verified:
            plans.append({**plan, "routine_history": profile.get("routine_history", {})})
    return scope, verified, plans


def refill_due(plan, today):
    remaining = doses_remaining(plan)
    return (plan["enabled"] and plan["starts_on"] <= today <= plan["ends_on"]
            and remaining is not None and remaining <= plan["refill_at"])


def owned_medicine_plan(plan_id, profile):
    scope, _, plans = medicine_data(profile)
    plan = next((item for item in plans if str(item["_id"]) == plan_id), None)
    if plan is None:
        raise HTTPException(404, "No schedule for this confirmed prescription was found.")
    return {**scope, "_id": plan["_id"], "revision": plan["revision"]}, plan


def update_plan(query, update, action):
    result = app_state.db.medicine_plans.update_one(query, {"$set": update, "$inc": {"revision": 1},
        "$push": {"history": {"action": action, "at": clock_now().isoformat(), "changes": [
            {"field": key, "value": value} for key, value in update.items()
        ]}},
    })
    if not result.matched_count:
        raise HTTPException(409, "The schedule changed. Refresh it and try again.")
    return {"saved": True}
