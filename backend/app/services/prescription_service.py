import re
from fractions import Fraction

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

PART = r"(?:\d(?:\.\d)?|\d/[2-4]|½|¼|¾)"
SEP = r"[+\-–—‐−]"
# A number followed by one of these is a course length ("1+0+1 - 7 days"), never a further dose.
COURSE_UNIT = r"\s*(?:days?|d|weeks?|wks?|w|months?|mths?|mo|দিন|সপ্তাহ|মাস)(?![a-z])"
DOSE_PATTERN_RE = re.compile(
    rf"(?<![\d/.+\-])({PART})\s*({SEP})\s*({PART})\s*\2\s*({PART})(?:\s*\2\s*({PART})(?![\d/.]|{COURSE_UNIT}))?"
    rf"(?![\d/.]|\s*{SEP}\s*(?!\d+(?:\.\d+)?{COURSE_UNIT})\d)",
    re.IGNORECASE,
)
PATTERN_SLOTS = {3: ("morning", "noon", "night"), 4: ("morning", "noon", "evening", "night")}
FRACTIONS = str.maketrans({"½": "1/2", "¼": "1/4", "¾": "3/4"})
DURATION_RE = re.compile(
    r"(?:for\s+)?([0-9০-৯]+\s*(?:days?|weeks?|months?|দিন|সপ্তাহ|মাস)|চলবে|continue)",
    re.IGNORECASE,
)


def parse_dose_pattern(text: str) -> dict | None:
    """Parse a positional dose pattern such as 1+0+1 (morning, noon, night) or 1+1+1+1."""
    matches = list(DOSE_PATTERN_RE.finditer((text or "").translate(BANGLA_DIGITS)))
    if len(matches) != 1:
        return None
    parts = [part for part in (matches[0][1], matches[0][3], matches[0][4], matches[0][5]) if part is not None]
    try:
        amounts = [Fraction(part.translate(FRACTIONS)) for part in parts]
    except (ValueError, ZeroDivisionError):
        return None
    if any(amount > 4 for amount in amounts) or not any(amount > 0 for amount in amounts):
        return None
    names = PATTERN_SLOTS[len(amounts)]
    return {
        "pattern": "+".join(_amount_text(amount) for amount in amounts),
        "quantities": {name: _amount_text(amount) for name, amount in zip(names, amounts) if amount > 0},
    }


def _amount_text(amount: Fraction) -> str:
    """Write halves below one as 1/2 but 1.5 as a decimal, so the text parses back to the same pattern."""
    if amount.denominator == 1 or amount < 1:
        return str(amount)
    return str(float(amount)) if (amount * 10).denominator == 1 else str(amount)


def scheduled_quantities(text: str) -> dict[str, str]:
    """Return the units written in a single, valid positional schedule."""
    return (parse_dose_pattern(text) or {}).get("quantities", {})


def dose_pattern_text(text: str) -> str:
    return (parse_dose_pattern(text) or {}).get("pattern", "")


def _extract_slots(text: str) -> list[str]:
    slots: list[str] = []

    def add(slot: str) -> None:
        if slot not in slots:
            slots.append(slot)

    if DOSE_PATTERN_RE.search(text.translate(BANGLA_DIGITS)):
        return list(scheduled_quantities(text))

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
        r"(?:খাবার(?:ের)?|খাওয়ার|খাওয়ার)\s*(?:\d+\s*(?:মিনিট|ঘণ্টা|ঘন্টা)\s*)?আগে|খালি\s*পেটে",
        lowered,
    ):
        return "before_meal"
    if re.search(
        r"\b(?:after\s+(?:meal|meals|food|breakfast|lunch|dinner)|pc)\b|"
        r"(?:খাবার(?:ের)?|খাওয়ার|খাওয়ার)\s*(?:\d+\s*(?:মিনিট|ঘণ্টা|ঘন্টা)\s*)?পর(?:ে)?|ভরা\s*পেটে",
        lowered,
    ):
        return "after_meal"
    if re.search(r"\b(?:with\s+(?:meals?|food|breakfast|lunch|dinner)|during\s+meals?)\b|খাবার(?:ের)?\s*(?:সাথে|সঙ্গে)", lowered):
        return "with_meal"
    return None


def _extract_duration(text: str) -> str | None:
    match = DURATION_RE.search(text)
    return match.group(1).strip() if match else None


def analyze_prescription_line(line: dict) -> dict:
    """Structure a confirmed prescription row without altering confirmed text."""
    combined = " ".join(part for part in (line.get("detail", ""), line.get("dosage", ""), line.get("value", "")) if part).strip()
    slots = _extract_slots(combined)
    meal_instruction = (
        _extract_meal_instruction(line.get("meal_instruction") or "") or _extract_meal_instruction(combined)
    )
    duration = _extract_duration(line.get("duration") or line.get("detail", ""))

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
        "quantities": scheduled_quantities(combined),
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
