import re

from ..processing.prescription_parser import BANGLA_DIGITS
from ..safety.confirmation_gate import CONFIRMED, review_status

SLOT_LABELS = {
    "morning": {"bn": "সকাল", "en": "Morning"},
    "noon": {"bn": "দুপুর", "en": "Noon"},
    "evening": {"bn": "বিকাল / সন্ধ্যা", "en": "Evening"},
    "night": {"bn": "রাত", "en": "Night"},
    "daily": {"bn": "প্রতিদিন (নির্ধারিত সময়ে)", "en": "Once daily"},
    "as_needed": {"bn": "প্রয়োজনে", "en": "As needed"},
    "other": {"bn": "প্রেসক্রিপশনের নির্দেশ অনুযায়ী", "en": "As prescribed"},
}

MEAL_LABELS = {
    "before_meal": {"bn": "খাবার আগে", "en": "Before meal"},
    "after_meal": {"bn": "খাবার পর", "en": "After meal"},
    "with_meal": {"bn": "খাবারের সাথে", "en": "With meal"},
}

SCHEDULE_3_RE = re.compile(
    r"(?<![\d/])([0-9০-৯½]+(?:/[1-9০-৯]+)?)\s*[+\-]\s*([0-9০-৯½]+(?:/[1-9০-৯]+)?)\s*[+\-]\s*([0-9০-৯½]+(?:/[1-9০-৯]+)?)(?:\s*[+\-]\s*([0-9০-৯½]+(?:/[1-9০-৯]+)?))?(?![\d/])"
)
DURATION_RE = re.compile(
    r"(?:for\s+)?([0-9০-৯]+\s*(?:days?|weeks?|months?|দিন|সপ্তাহ|মাস)|চলবে|continue)",
    re.IGNORECASE,
)


def _is_nonzero(part: str) -> bool:
    normalized = part.translate(BANGLA_DIGITS).strip()
    if normalized == "½":
        return True
    if "/" in normalized:
        num = normalized.split("/", 1)[0]
        return num.isdigit() and int(num) > 0
    try:
        return float(normalized) > 0
    except ValueError:
        return False


def _extract_slots(text: str) -> list[str]:
    slots: list[str] = []

    def add(slot: str) -> None:
        if slot not in slots:
            slots.append(slot)

    if match := SCHEDULE_3_RE.search(text):
        parts = [group for group in match.groups() if group is not None]
        if len(parts) == 3:
            slot_names = ("morning", "noon", "night")
        else:
            slot_names = ("morning", "noon", "evening", "night")
        for slot_name, part in zip(slot_names, parts):
            if _is_nonzero(part):
                add(slot_name)
        return slots

    lowered = text.casefold()
    if re.search(r"\b(?:qds|qid|4\s*times)\b|দিনে\s*[৪4]\s*বার", lowered):
        for name in ("morning", "noon", "evening", "night"):
            add(name)
    elif re.search(r"\b(?:tds|tid|thrice\s+daily|3\s*times)\b|দিনে\s*[৩3]\s*বার", lowered):
        for name in ("morning", "noon", "night"):
            add(name)
    elif re.search(r"\b(?:bd|bid|twice\s+daily|2\s*times)\b|দিনে\s*[২2]\s*বার", lowered):
        for name in ("morning", "night"):
            add(name)

    if re.search(r"\b(?:morning|breakfast)\b|সকালে", lowered):
        add("morning")
    if re.search(r"\b(?:noon|midday|lunch)\b|দুপুরে", lowered):
        add("noon")
    if re.search(r"\bevening\b|বিকালে|সন্ধ্যায়|সন্ধায়", lowered):
        add("evening")
    if re.search(r"\b(?:hs|bedtime|night|dinner)\b|রাতে|ঘুমানোর\s*আগে", lowered):
        add("night")
    if re.search(r"\b(?:sos|prn|as\s+needed|when\s+needed)\b|প্রয়োজনে|প্রয়োজনে", lowered):
        add("as_needed")
    if not slots and re.search(r"\b(?:od|once\s+daily|daily)\b|প্রতিদিন", lowered):
        add("daily")

    return slots


def _extract_meal_instruction(text: str) -> str | None:
    lowered = text.casefold()
    if re.search(
        r"\b(?:before\s+(?:meal|meals|food|breakfast|lunch|dinner)|empty\s+stomach|ac)\b|"
        r"খাবার\s*আগে|খাওয়ার\s*আগে|খাওয়ার\s*আগে|খাবারের\s*আগে|খালি\s*পেটে",
        lowered,
    ):
        return "before_meal"
    if re.search(
        r"\b(?:after\s+(?:meal|meals|food|breakfast|lunch|dinner)|pc)\b|"
        r"খাবার(?:ের)?\s*পর(?:ে)?|খাওয়ার\s*পর(?:ে)?|খাওয়ার\s*পর(?:ে)?|ভরা\s*পেটে",
        lowered,
    ):
        return "after_meal"
    if re.search(r"\b(?:with\s+(?:meal|food)|during\s+meal)\b|খাবার(?:ের)?\s*(?:সাথে|সঙ্গে)", lowered):
        return "with_meal"
    return None


def _extract_duration(text: str) -> str | None:
    match = DURATION_RE.search(text)
    return match.group(1).strip() if match else None


def analyze_prescription_line(line: dict) -> dict:
    """Structure a confirmed prescription row without altering confirmed text."""
    combined = " ".join(part for part in (line.get("detail", ""), line.get("value", "")) if part).strip()
    slots = _extract_slots(combined)
    meal_instruction = (
        _extract_meal_instruction(line.get("meal_instruction") or "") or _extract_meal_instruction(combined)
    )
    duration = _extract_duration(line.get("detail", ""))

    en_parts = [SLOT_LABELS[slot]["en"] for slot in slots]
    bn_parts = [SLOT_LABELS[slot]["bn"] for slot in slots]
    if meal_instruction:
        en_parts.append(MEAL_LABELS[meal_instruction]["en"])
        bn_parts.append(MEAL_LABELS[meal_instruction]["bn"])
    if duration:
        en_parts.append(duration)
        bn_parts.append(duration)

    if en_parts:
        summary_en = "Confirmed schedule: " + " · ".join(en_parts)
        summary_bn = "নিশ্চিতকৃত সময়সূচি: " + " · ".join(bn_parts)
    else:
        summary_en = "Confirmed as written. Follow the exact timing on your original prescription."
        summary_bn = "আপনার নিশ্চিত করা তথ্য অনুযায়ী দেখানো হচ্ছে। মূল প্রেসক্রিপশনের সময়সূচি অনুসরণ করুন।"

    return {
        **line,
        "slots": slots,
        "meal_instruction": meal_instruction,
        "duration": duration,
        "summary": {"bn": summary_bn, "en": summary_en},
    }


def build_medicine_schedule(records: list[dict]) -> dict:
    """Build daily schedule groups strictly from confirmed prescription records."""
    confirmed_prescriptions = [
        record
        for record in records
        if record.get("kind") == "prescription" and review_status(record) == CONFIRMED
    ]
    confirmed_prescriptions.sort(
        key=lambda item: str(item.get("review", {}).get("recorded_on", "")),
        reverse=True,
    )

    slot_order = ("morning", "noon", "evening", "night", "daily", "as_needed", "other")
    grouped: dict[str, list[dict]] = {slot: [] for slot in slot_order}
    prescriptions: list[dict] = []

    for record in confirmed_prescriptions:
        review = record["review"]
        analyzed_lines = [analyze_prescription_line(line) for line in review["lines"]]
        record_id = str(record["_id"])
        prescriptions.append({
            "id": record_id,
            "filename": record["filename"],
            "recorded_on": str(review["recorded_on"]),
            "lines": analyzed_lines,
        })
        for line in analyzed_lines:
            target_slots = line["slots"] or ["other"]
            for slot in target_slots:
                grouped[slot].append({
                    "prescription_id": record_id,
                    "filename": record["filename"],
                    "recorded_on": str(review["recorded_on"]),
                    "label": line["label"],
                    "value": line["value"],
                    "detail": line.get("detail", ""),
                    "meal_instruction": line["meal_instruction"],
                    "duration": line["duration"],
                })

    schedule = [
        {"slot": slot, "title": SLOT_LABELS[slot], "items": grouped[slot]}
        for slot in slot_order
        if grouped[slot]
    ]
    return {"schedule": schedule, "prescriptions": prescriptions}
