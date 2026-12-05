import re


BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

DOSE = re.compile(
    r"(?:^|(?<=[\s(]))\d+(?:[./]\d+)?\s*(?:mcg|[µμ]g|mg|g|ml|iu|units?|tablets?|tabs?|capsules?|caps?|drops?|"
    r"মি\.?গ্রা\.?|মিলিগ্রাম|মিলি|ট্যাবলেট|ক্যাপসুল|ফোঁটা)(?!\w)", re.IGNORECASE,
)
TIMING = re.compile(
    r"(?<!\w)(?:\d{1,2}\s*[+–-]\s*\d{1,2}\s*[+–-]\s*\d{1,2}|(?:once|twice|three times|\d+ times)\s+(?:a day|daily)|"
    r"(?:every|each)\s+(?:morning|evening|night|\d+ hours?)|morning|noon|afternoon|evening|"
    r"at bedtime|as needed|daily|সকাল(?:ে)?|দুপুর(?:ে)?|সন্ধ্যা(?:য়)?|রাত(?:ে)?)(?!\w)", re.IGNORECASE,
)
MEAL = re.compile(
    r"(?<!\w)(?:(?:before|after|with)\s+(?:a\s+)?(?:food|meals?|breakfast|lunch|dinner)|"
    r"on an empty stomach|খাবার(?:ের)?\s+(?:আগে|পরে|সাথে|সঙ্গে)|খাওয়ার\s+(?:আগে|পরে)|খালি পেটে)(?!\w)",
    re.IGNORECASE,
)
MEDICINE_LABEL = re.compile(r"^(?:medicine|drug|ওষুধ)\s*:\s*", re.IGNORECASE)
NUMBERING = re.compile(r"^\d+[.)]\s+")
INSTRUCTION_PREFIX = re.compile(r"^(?:[-–—•]\s+)?\(?\s*")
METADATA = re.compile(r"^(?:patient|doctor|clinic|hospital|date|age|weight|diagnosis|advice|signature)\b", re.IGNORECASE)


def suggested_prescription_rows(text: str) -> list[dict[str, str]]:
    """Return literal OCR suggestions without deriving directions from a dose or name."""
    rows = []
    previous = None
    for raw_line in text.splitlines():
        line = NUMBERING.sub("", raw_line.strip())
        if not line or METADATA.match(line):
            previous = None
            continue
        label = MEDICINE_LABEL.match(line)
        if label:
            line = line[label.end():]
        doses = list(DOSE.finditer(line))
        dose = doses[0] if doses else None
        instructions_start = dose.end() if dose else 0
        timing = TIMING.search(line, instructions_start)
        meal = MEAL.search(line, instructions_start)
        continuation_start = INSTRUCTION_PREFIX.match(line).end()
        if previous is not None and not label and not dose and (
            (timing and timing.start() == continuation_start) or (meal and meal.start() == continuation_start)
        ):
            if timing and not previous["detail"]:
                previous["detail"] = timing.group()
            if meal and not previous["meal_instruction"]:
                previous["meal_instruction"] = meal.group()
            continue
        previous = None
        if not (label or dose or timing):
            continue

        markers = [match.start() for match in (dose, timing, meal) if match]
        name = line[:min(markers, default=len(line))].rstrip(" \t:|,;–—-(").lstrip(" \t:|,;–—-")
        if not name or not any(char.isalpha() for char in name) or len(name) > 160:
            continue
        # Keep adjacent timing words together, but leave unrelated tail text in the raw draft.
        timing_text = ""
        if timing:
            end = min((position for position in markers if position > timing.start()), default=len(line))
            candidates = list(TIMING.finditer(line, timing.start(), end))
            last = timing
            for candidate in candidates[1:]:
                gap = line[last.end():candidate.start()]
                if not re.fullmatch(r"[\s,/+&-]*|\s+and\s+", gap, re.IGNORECASE):
                    break
                last = candidate
            timing_text = line[timing.start():last.end()]
        dose_text = dose.group() if dose else ""
        if len(doses) > 1:
            gaps = (line[first.end():second.start()] for first, second in zip(doses, doses[1:]))
            dose_text = line[dose.start():doses[-1].end()] if all(
                re.fullmatch(r"[\s,:;|/-]*(?:take\s+)?", gap, re.IGNORECASE) for gap in gaps
            ) else ""
        previous = {
            "label": name, "value": dose_text if len(dose_text) <= 250 else "",
            "detail": timing_text if len(timing_text) <= 250 else "",
            "meal_instruction": meal.group() if meal else "",
        }
        rows.append(previous)
        if len(rows) == 100:
            break
    return rows
