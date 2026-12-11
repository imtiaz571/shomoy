import base64
import hashlib
import json
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .medicine_schedule import DHAKA, slots


SCOPE = "https://www.googleapis.com/auth/calendar.app.created"
API = "https://www.googleapis.com/calendar/v3"
TOKEN_URL = "https://oauth2.googleapis.com/token"


class CalendarError(Exception):
    def __init__(self, status=0):
        self.status = status


def calendar_config():
    client_id, secret, redirect, key = (os.getenv(f"SOMOY_CALENDAR_{name}", "").strip()
                                        for name in ("CLIENT_ID", "CLIENT_SECRET", "REDIRECT_URI", "TOKEN_KEY"))
    if not all((client_id, secret, redirect, key)):
        return None
    try:
        raw_key = base64.b64decode(key, altchars=b"-_", validate=True)
        return {"client_id": client_id, "client_secret": secret, "redirect_uri": redirect,
                "cipher": AESGCM(raw_key)} if len(raw_key) == 32 else None
    except ValueError:
        return None


def seal_token(config, profile_id, token):
    nonce = os.urandom(12)
    return nonce + config["cipher"].encrypt(nonce, token.encode(), str(profile_id).encode())


def open_token(config, binding):
    encrypted = binding["token"]
    try:
        return config["cipher"].decrypt(encrypted[:12], encrypted[12:], str(binding["_id"]).encode()).decode()
    except (InvalidTag, ValueError) as error:
        raise CalendarError() from error


def calendar_json(url, *, method="GET", token=None, body=None, form=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if form is not None:
        data = urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    try:
        with urlopen(Request(url, data=data, headers=headers, method=method), timeout=6) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except HTTPError as error:
        raise CalendarError(error.code) from error
    except (URLError, TimeoutError, ValueError) as error:
        raise CalendarError() from error


def exchange_token(config, **grant):
    return calendar_json(TOKEN_URL, method="POST", form={
        "client_id": config["client_id"], "client_secret": config["client_secret"], **grant,
    })


def calendar_events(verified, plans, now):
    days = defaultdict(lambda: defaultdict(list))
    for plan in plans:
        if not plan["enabled"]:
            continue
        line = verified[plan["report_id"], plan["line_index"], plan["source_version"]]
        day = max(now.date(), datetime.fromisoformat(plan["starts_on"]).date())
        end = datetime.fromisoformat(plan["ends_on"]).date()
        while day <= end:
            for dose in slots(plan, day, now):
                details = [line["label"], line.get("value"), dose.get("quantity") or line.get("dosage"),
                           line.get("meal_instruction")]
                days[dose["at"]][day].append(" · ".join(part for part in details if part))
            day += timedelta(days=1)
    events = {}
    for at, day_entries in days.items():
        ranges = []
        for day, entries in sorted(day_entries.items()):
            description = "\n".join(sorted(entries))
            if ranges and ranges[-1][1] + timedelta(days=1) == day and ranges[-1][2] == description:
                ranges[-1][1] = day
            else:
                ranges.append([day, day, description])
        for first, last, description in ranges:
            start = datetime.fromisoformat(f"{first}T{at}").replace(tzinfo=DHAKA)
            until = datetime.fromisoformat(f"{last}T{at}").replace(tzinfo=DHAKA).astimezone(timezone.utc)
            labels = ", ".join(entry.split(" · ")[0] for entry in sorted(description.split("\n")))
            event = {"summary": f"ওষুধ খান: {labels} · Take: {labels}"[:250], "description": description,
                     "start": {"dateTime": start.isoformat(), "timeZone": "Asia/Dhaka"},
                     "end": {"dateTime": (start + timedelta(minutes=5)).isoformat(), "timeZone": "Asia/Dhaka"},
                     "reminders": {"useDefault": False, "overrides": [{"method": "popup", "minutes": 0}]}}
            if first != last:
                event["recurrence"] = [f"RRULE:FREQ=DAILY;UNTIL={until:%Y%m%dT%H%M%SZ}"]
            fingerprint = hashlib.sha256(json.dumps(event, sort_keys=True).encode()).hexdigest()
            event["extendedProperties"] = {"private": {"somoySchedule": fingerprint}}
            events[fingerprint] = event
    return events


def sync_events(calendar_id, token, desired):
    url = f"{API}/calendars/{quote(calendar_id, safe='')}/events"
    page_token = ""
    existing = []
    while True:
        params = {"maxResults": 250, "fields": "nextPageToken,items(id,extendedProperties)"}
        if page_token:
            params["pageToken"] = page_token
        page = calendar_json(f"{url}?{urlencode(params)}", token=token)
        existing.extend(page.get("items", []))
        page_token = page.get("nextPageToken")
        if not page_token:
            break
    kept = set()
    for event in existing:
        fingerprint = event.get("extendedProperties", {}).get("private", {}).get("somoySchedule")
        if fingerprint and (fingerprint not in desired or fingerprint in kept):
            try:
                calendar_json(f"{url}/{quote(event['id'], safe='')}", method="DELETE", token=token)
            except CalendarError as error:
                if error.status not in (404, 410):
                    raise
        elif fingerprint:
            kept.add(fingerprint)
    for fingerprint, event in desired.items():
        if fingerprint not in kept:
            calendar_json(url, method="POST", token=token, body=event)
