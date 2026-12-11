import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import jwt
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from .medicine_schedule import slot_reminder_text, slots


PUSH_HOSTS = {"fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com",
              "push.services.mozilla.com"}


class PushKeys(BaseModel):
    auth: str = Field(pattern=r"^[A-Za-z0-9_-]{22,24}={0,2}$")
    p256dh: str = Field(pattern=r"^[A-Za-z0-9_-]{86,88}={0,2}$")


class PushSubscription(BaseModel):
    endpoint: str = Field(max_length=2048)
    keys: PushKeys

    @field_validator("endpoint")
    @classmethod
    def provider_endpoint(cls, value):
        parts = urlsplit(value)
        if (parts.scheme != "https" or parts.hostname not in PUSH_HOSTS or parts.username or parts.password
                or parts.port not in (None, 443) or parts.fragment or not parts.path.startswith("/")
                or any(char.isspace() for char in value)):
            raise ValueError("This browser push provider is unsupported.")
        return value


def push_public_key():
    if all(os.getenv(name) for name in ("SOMOY_PUSH_PRIVATE_KEY", "SOMOY_PUSH_SUBJECT", "SOMOY_REMINDER_SECRET")):
        return os.getenv("SOMOY_PUSH_PUBLIC_KEY", "")
    return ""


def upcoming_events(plan, now):
    day = now.date()
    for dose in slots(plan, day, now):
        at = datetime.fromisoformat(f"{day}T{dose['at']}").replace(tzinfo=now.tzinfo)
        snooze = dose.get("snoozed_until")
        if dose["status"] == "due":
            send_at = datetime.fromisoformat(snooze) if snooze else at
            if timedelta(0) <= now - send_at < timedelta(minutes=5):
                yield "dose", dose, send_at.isoformat()
        meal = {"morning": "breakfast", "noon": "lunch", "evening": "snack", "night": "dinner"}.get(dose.get("period"))
        if meal and plan.get("meal_basis") and dose["status"] == "upcoming":
            meal_at = at - timedelta(minutes=plan["meal_basis"]["offset"])
            if timedelta(minutes=10) < meal_at - now <= timedelta(minutes=15):
                yield "meal", dose, meal_at.isoformat()

    previous = day - timedelta(days=1)
    if plan.get("snooze", {}).get(previous.isoformat()):
        for dose in slots(plan, previous, now):
            snooze = dose.get("snoozed_until")
            if snooze and timedelta(0) <= now - datetime.fromisoformat(snooze) < timedelta(minutes=5):
                yield "dose", {**dose, "on": previous.isoformat()}, snooze


def payload_for(profile, plan, medicine, event, now, secret):
    kind, dose, marker = event
    date = now.date().isoformat()
    tag = f"{kind}:{plan['_id']}:{date}:{dose['at']}:{marker}"
    text = " · ".join(part for part in (profile["name"], medicine["label"], medicine.get("dosage") or dose.get("quantity"),
                                       medicine.get("value"), dose["at"], medicine.get("meal_instruction")) if part)
    payload = {"tag": tag, "title": "Upcoming meal" if kind == "meal" else "Scheduled medication is due",
               "body": text, "profile_id": str(profile["_id"]),
               "report_id": str(plan["report_id"]) if plan["report_id"] else None}
    if kind == "dose":
        payload["action_token"] = jwt.encode({
            "aud": "somoy-dose-action", "sub": profile["user_id"], "profile": str(profile["_id"]),
            "plan": str(plan["_id"]), "day": date, "at": dose["at"], "event": marker,
            "exp": now + timedelta(hours=2),
        }, secret, algorithm="HS256")
    return payload


def group_payload(profile, kind, at, marker, items, now, secret):
    """One notification for every medicine of a profile due at the same moment."""
    date = items[0][2].get("on", now.date().isoformat())
    labels = []
    for plan, medicine, dose in items:
        quantity = medicine.get("dosage") or dose.get("quantity")
        labels.append(f"{medicine['label']} ({quantity})" if quantity else medicine["label"])
    periods = {dose.get("period") for _, _, dose in items}
    text = slot_reminder_text(labels, periods.pop() if len(periods) == 1 else None)
    if kind == "meal":
        # Sent before the meal for doses that are due later, so it must not say "take now".
        names = ", ".join(labels)
        text = {**text, "bn": f"{at}-এ খেতে হবে: {names}", "en": f"Take at {at}: {names}"}
    report_ids = {str(plan["report_id"]) if plan["report_id"] else None for plan, _, _ in items}
    payload = {"tag": f"{kind}:{profile['_id']}:{date}:{at}:{marker}",
               "title": "খাবারের সময় · Upcoming meal" if kind == "meal" else text["title"],
               "body": f"{profile['name']}: {text['bn']}\n{text['en']}",
               "profile_id": str(profile["_id"]),
               "report_id": report_ids.pop() if len(report_ids) == 1 else None}
    if kind == "dose":
        plan_ids = [str(plan["_id"]) for plan, _, _ in items]
        payload["action_token"] = jwt.encode({
            "aud": "somoy-dose-action", "sub": profile["user_id"], "profile": str(profile["_id"]),
            "plan": plan_ids[0], "plans": plan_ids, "day": date, "at": at, "event": marker,
            "exp": now + timedelta(hours=2),
        }, secret, algorithm="HS256")
    return payload


def deliver_notification(db, subscription, payload, now):
    from pywebpush import WebPushException, webpush
    from requests import Session

    class PushSession(Session):
        def request(self, method, url, **kwargs):
            return super().request(method, url, **{**kwargs, "allow_redirects": False})

    dispatch_id = hashlib.sha256(f"{subscription['_id']}:{payload['tag']}".encode()).hexdigest()
    current = now.astimezone(timezone.utc)
    lease = current + timedelta(seconds=45)
    try:
        db.push_receipts.insert_one({"_id": dispatch_id, "expires_at": current + timedelta(days=2),
                                     "leased_until": lease, "sent": False})
    except DuplicateKeyError:
        claimed = db.push_receipts.update_one({"_id": dispatch_id, "sent": False, "leased_until": {"$lte": current}},
                                              {"$set": {"leased_until": lease}})
        if not claimed.modified_count:
            return False
    claim = {"_id": dispatch_id, "leased_until": lease}
    try:
        destination = PushSubscription.model_validate(subscription["subscription"])
        with PushSession() as session:
            session.trust_env = False
            webpush(subscription_info=destination.model_dump(), data=json.dumps(payload, ensure_ascii=False),
                    vapid_private_key=os.environ["SOMOY_PUSH_PRIVATE_KEY"],
                    vapid_claims={"sub": os.environ["SOMOY_PUSH_SUBJECT"]}, ttl=300, timeout=4,
                    requests_session=session)
    except WebPushException as error:
        if getattr(error.response, "status_code", None) in (404, 410):
            db.push_subscriptions.delete_one({"_id": subscription["_id"]})
        db.push_receipts.delete_one(claim)
        return False
    except (OSError, ValueError):
        db.push_receipts.delete_one(claim)
        return False
    db.push_receipts.update_one(claim, {"$set": {"sent": True}})
    return True
