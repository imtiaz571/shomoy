import re
import unicodedata

BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

DOSAGE_FORM = (
    r"(?:tab(?:let)?s?|cap(?:sule)?s?|syp\.?|syrup|susp(?:ension)?|inj(?:ection)?|"
    r"eye\s+drops?|ear\s+drops?|nasal\s+spray|drops?|spray|cream|oint(?:ment)?|gel|"
    r"inh(?:aler)?|neb(?:ulizer)?|supp(?:ository)?|powder|sachet|sol(?:ution)?|lotion|"
    r"mouthwash|gargle|ট্যাব(?:লেট)?|ক্যাপ(?:সুল)?|সিরাপ|সাসপেনশন|ইনজেকশন|ড্রপ)"
)
DOSAGE_PREFIX_RE = re.compile(rf"^(?P<form>{DOSAGE_FORM})\.?\s+", re.IGNORECASE)
LEADING_LIST_RE = re.compile(
    r"^(?:(?:rx|r/)\b[\s:.-]*|(?:\(\s*[0-9০-৯]{1,2}\s*\)|[0-9০-৯]{1,2}[.):])\s*|[•*]\s+|-\s+)",
    re.IGNORECASE,
)

NUMBER = r"(?:\d+(?:\.\d+)?|\.\d+|[০-৯]+(?:\.[০-৯]+)?)"
STRENGTH_UNIT = (
    r"(?:mg/ml|mg/\d+\s*ml|mcg/ml|iu/ml|mg|mcg|µg|μg|ug|gm|g|ml|iu|%|"
    r"মি\.গ্রা\.?|মি\.লি\.?|গ্রাম)"
)
QUANTITY_UNIT = (
    r"(?:tablets?|tabs?|capsules?|caps?|tsps?|tbsps?|teaspoons?|tablespoons?|"
    r"drops?|puffs?|sprays?|sachets?|vials?|ampoules?|amps?|patch(?:es)?|"
    r"টি|টা|চামচ|ফোঁটা)"
)
STRENGTH_RE = re.compile(
    rf"(?P<dose>{NUMBER}(?:\s*/\s*{NUMBER})?\s*{STRENGTH_UNIT}(?:\s*/\s*(?:{NUMBER}\s*)?{STRENGTH_UNIT})?)",
    re.IGNORECASE,
)
QUANTITY_DOSE_RE = re.compile(
    rf"(?P<dose>(?:[0-9০-৯]+(?:/[0-9০-৯]+)?|½)\s*{QUANTITY_UNIT})(?!\w)",
    re.IGNORECASE,
)
LAB_OR_VITAL_UNIT_RE = re.compile(
    rf"{NUMBER}\s*(?:mmhg|bpm|g/dl|mg/dl|mmol/l|u/l|iu/l|fl|pg|kg|cm|ft|years?|yrs?|°[cf]|10\^\d+/[a-zµμ]+)\b",
    re.IGNORECASE,
)

SCHEDULE_PART = r"(?:[0-9০-৯]{1,2}(?:/[1-9০-৯])?|½)"
SCHEDULE_CODE = rf"(?<!\d){SCHEDULE_PART}(?:\s*[+\-]\s*{SCHEDULE_PART}){{2,3}}(?!\d)"
FREQ_ABBR = r"(?:OD|BD|BID|TDS|TID|QDS|QID|HS|SOS|PRN|STAT|AC|PC|q\d+h)"
TIMING_PHRASE = (
    r"(?:once\s+daily|twice\s+daily|thrice\s+daily|(?:two|three|four)\s+times(?:\s+a\s+day|\s+daily)?|"
    r"every\s+\d+\s+hours?|before\s+(?:meal|meals|food|breakfast|lunch|dinner)|"
    r"after\s+(?:meal|meals|food|breakfast|lunch|dinner)|with\s+(?:meal|food)|"
    r"empty\s+stomach|at\s+bedtime|at\s+night|in\s+the\s+morning|as\s+needed|when\s+needed|"
    r"(?:for\s+)?\d+\s*(?:days?|weeks?|months?)|"
    r"খাবার\s*আগে|খাওয়ার\s*আগে|খাওয়ার\s*আগে|খাবারের\s*আগে|খালি\s*পেটে|"
    r"খাবার\s*পর(?:ে)?|খাওয়ার\s*পর(?:ে)?|খাওয়ার\s*পর(?:ে)?|ভরা\s*পেটে|"
    r"সকালে|দুপুরে|রাতে|ঘুমানোর\s*আগে|প্রতিদিন|প্রয়োজনে|প্রয়োজনে|চলবে|"
    r"দিনে\s*[0-9০-৯]+\s*বার|[0-9০-৯]+\s*(?:দিন|সপ্তাহ|মাস))"
)
TIMING_RE = re.compile(
    rf"(?P<timing>(?:{SCHEDULE_CODE})|(?<![A-Za-z0-9]){FREQ_ABBR}(?![A-Za-z0-9])|{TIMING_PHRASE})",
    re.IGNORECASE,
)
SCHEDULE_ONLY_RE = re.compile(
    rf"(?:{SCHEDULE_CODE}|(?<![A-Za-z0-9]){FREQ_ABBR}(?![A-Za-z0-9]))",
    re.IGNORECASE,
)

METADATA_PREFIXES = {
    "age", "patient", "patient name", "patient id", "patient age", "reg", "reg no",
    "date", "visit date", "dob", "sex", "gender", "weight", "wt", "height", "ht",
    "bp", "blood pressure", "pulse", "hr", "temp", "temperature", "spo2", "bmi",
    "dr", "doctor", "prof", "hospital", "clinic", "diagnostic", "diagnostics",
    "chamber", "address", "phone", "mobile", "mob", "tel", "email", "web", "rx",
    "c/c", "chief complaint", "chief complaints", "h/o", "o/e", "on examination",
    "diagnosis", "dx", "p/a", "cns", "cvs", "rs", "investigation", "investigations",
    "adv", "advice", "follow up", "followup", "next visit", "signature", "sign",
    "note", "notes", "page", "রোগীর নাম", "বয়স", "বয়স", "তারিখ", "ওজন",
    "রক্তচাপ", "পরামর্শ", "স্বাক্ষর",
}
HEADER_KEYWORD_RE = re.compile(
    r"^(?:dr\.|prof\.|patient\b|age\b|sex\b|gender\b|date\b|weight\b|bp\b|pulse\b|"
    r"temp\b|spo2\b|diagnosis\b|dx\b|c/c\b|o/e\b|h/o\b|advice\b|follow\s*up\b|"
    r"next\s*visit\b|signature\b|rx\b|রোগীর\s*নাম|বয়স|বয়স|তারিখ|পরামর্শ|স্বাক্ষর)",
    re.IGNORECASE,
)


def _clean_text(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).split())


def _strip_edge_separators(value: str) -> str:
    return re.sub(r"^[\s|:;,\-–—·•×]+|[\s|:;,\-–—·•×]+$", "", value).strip()


def _is_metadata(line: str) -> bool:
    normalized = _clean_text(line)
    if not normalized or len(normalized) < 3:
        return True
    head = re.split(r"[:|\t]| {2,}", normalized, maxsplit=1)[0].strip(" .:()-").casefold()
    if head in METADATA_PREFIXES:
        return True
    if HEADER_KEYWORD_RE.match(normalized):
        return True
    if LAB_OR_VITAL_UNIT_RE.search(normalized) and not DOSAGE_PREFIX_RE.match(normalized):
        return True
    return False


def _extract_dose_and_name(segment: str) -> tuple[str, str]:
    """Split a medicine+dose segment into (medicine_name, dose)."""
    text = _clean_text(segment)
    doses: list[str] = []
    spans: list[tuple[int, int]] = []

    for match in STRENGTH_RE.finditer(text):
        doses.append(match.group("dose").strip())
        spans.append(match.span())

    for match in QUANTITY_DOSE_RE.finditer(text):
        s_start, s_end = match.span()
        if any(not (s_end <= a or s_start >= b) for a, b in spans):
            continue
        doses.append(match.group("dose").strip())
        spans.append((s_start, s_end))

    if not spans:
        return _strip_edge_separators(text), ""

    # Remove extracted dose tokens from medicine name cleanly.
    spans.sort()
    parts: list[str] = []
    cursor = 0
    for start, end in spans:
        if start > cursor:
            parts.append(text[cursor:start])
        cursor = end
    if cursor < len(text):
        parts.append(text[cursor:])
    name = _strip_edge_separators(" ".join(parts))
    dose = " · ".join(doses)
    return name, dose


def _clean_detail(detail: str) -> str:
    cleaned = _clean_text(detail)
    cleaned = re.sub(r"^[\s|:;,\-–—·]+|[\s|:;,\-–—·]+$", "", cleaned)
    return cleaned


def _parse_columns(columns: list[str]) -> dict[str, str] | None:
    cols = [_strip_edge_separators(_clean_text(col)) for col in columns]
    cols = [col for col in cols if col]
    if len(cols) < 2:
        return None
    if _is_metadata(cols[0]):
        return None

    col0 = cols[0]
    has_form = bool(DOSAGE_PREFIX_RE.match(col0))
    name_from_0, dose_from_0 = _extract_dose_and_name(col0)
    col1_is_dose = bool(STRENGTH_RE.fullmatch(cols[1]) or QUANTITY_DOSE_RE.fullmatch(cols[1]))

    if col1_is_dose:
        label = col0 if dose_from_0 and len(cols) >= 3 else (name_from_0 or col0)
        value = cols[1]
        if dose_from_0 and label == name_from_0 and dose_from_0.casefold() != value.casefold():
            value = f"{dose_from_0} · {value}"
        detail = _clean_detail(", ".join(cols[2:]))
        return {"label": label, "value": value, "detail": detail}

    if dose_from_0:
        detail = _clean_detail(", ".join(cols[1:]))
        return {"label": name_from_0 or col0, "value": dose_from_0, "detail": detail}

    # No mg/ml strength in col0; check if col1 has a quantity dose or timing code
    col1_joined = ", ".join(cols[1:])
    qty_match = QUANTITY_DOSE_RE.search(cols[1])
    if qty_match:
        dose = qty_match.group("dose").strip()
        rest_col1 = _strip_edge_separators(
            (cols[1][:qty_match.start()] + " " + cols[1][qty_match.end():]).strip()
        )
        detail_parts = [part for part in [rest_col1, *cols[2:]] if part]
        return {"label": col0, "value": dose, "detail": _clean_detail(", ".join(detail_parts))}

    if has_form and TIMING_RE.search(col1_joined):
        sched = SCHEDULE_ONLY_RE.search(col1_joined)
        value = sched.group(0).strip() if sched else cols[1]
        detail = _clean_detail(col1_joined if value != cols[1] else ", ".join(cols[2:]))
        return {"label": col0, "value": value, "detail": detail}

    return None


def _parse_single_line(raw_line: str) -> tuple[dict[str, str] | None, bool]:
    """Return (parsed_row, had_medicine_shape) for a single line."""
    raw_nfkc = unicodedata.normalize("NFKC", raw_line).strip()
    text = _clean_text(raw_nfkc)
    if not text or _is_metadata(text):
        return None, False

    had_list_marker = False
    while True:
        stripped = LEADING_LIST_RE.sub("", raw_nfkc, count=1).strip()
        if stripped == raw_nfkc:
            break
        had_list_marker = True
        raw_nfkc = stripped

    text = _clean_text(raw_nfkc)
    if not text or _is_metadata(text):
        return None, False

    has_form = bool(DOSAGE_PREFIX_RE.match(text))

    # Try explicit multi-column delimiters first (pipe, tab, or 2+ spaces)
    pipe_cols = re.split(r"\t+| {2,}|\s*\|\s*", raw_nfkc)
    if len(pipe_cols) >= 2:
        if row := _parse_columns(pipe_cols):
            return row, True

    # Try em-dash / en-dash / spaced hyphen / colon separators
    dash_cols = re.split(r"\s+[—–]\s+|\s+-\s+|\s*:\s*", text)
    if len(dash_cols) >= 2:
        if row := _parse_columns(dash_cols):
            return row, True

    # Single-space OCR text: split at earliest timing/meal/duration marker
    timing_match = TIMING_RE.search(text)
    if timing_match and timing_match.start() > 0:
        head = text[:timing_match.start()].strip()
        tail = text[timing_match.start():].strip()
        name, dose = _extract_dose_and_name(head)
        if name and dose:
            return {"label": name, "value": dose, "detail": _clean_detail(tail)}, True
        if name and (has_form or had_list_marker):
            sched = SCHEDULE_ONLY_RE.search(tail)
            if sched:
                after_sched = _strip_edge_separators(
                    (tail[:sched.start()] + " " + tail[sched.end():]).strip()
                )
                return {
                    "label": name,
                    "value": sched.group(0).strip(),
                    "detail": _clean_detail(after_sched),
                }, True
            qty = QUANTITY_DOSE_RE.search(tail)
            if qty:
                after_qty = _strip_edge_separators(
                    (tail[:qty.start()] + " " + tail[qty.end():]).strip()
                )
                return {
                    "label": name,
                    "value": qty.group("dose").strip(),
                    "detail": _clean_detail(after_qty),
                }, True

    # Medicine + strength on its own line (timing may follow on the next line)
    name, dose = _extract_dose_and_name(text)
    if name and dose and (has_form or had_list_marker or STRENGTH_RE.search(text)):
        return {"label": name, "value": dose, "detail": ""}, True

    # Dosage prefix alone (e.g., "1. Syp. Napa" followed by dose/timing on next line)
    if has_form and len(text) >= 5 and not TIMING_RE.match(text):
        return {"label": text, "value": "", "detail": ""}, True

    return None, False


def _is_continuation_line(line: str) -> bool:
    text = _clean_text(line)
    if not text or _is_metadata(text):
        return False
    if LEADING_LIST_RE.match(text) or DOSAGE_PREFIX_RE.match(text):
        return False
    if STRENGTH_RE.search(text) and not TIMING_RE.search(text) and not QUANTITY_DOSE_RE.match(text):
        return False
    return bool(
        TIMING_RE.match(text)
        or QUANTITY_DOSE_RE.match(text)
        or re.match(r"^(?:×|x\s*\d|take\b|apply\b|for\s+\d)", text, re.IGNORECASE)
        or (TIMING_RE.search(text) and len(text.split()) <= 10)
    )


def _merge_continuation(prev: dict[str, str], line: str) -> None:
    text = _clean_text(line)
    if not prev["value"]:
        qty = QUANTITY_DOSE_RE.search(text)
        if qty:
            prev["value"] = qty.group("dose").strip()
            text = _strip_edge_separators((text[:qty.start()] + " " + text[qty.end():]).strip())
        elif sched := SCHEDULE_ONLY_RE.search(text):
            prev["value"] = sched.group(0).strip()
            text = _strip_edge_separators((text[:sched.start()] + " " + text[sched.end():]).strip())
    if text:
        prev["detail"] = f"{prev['detail']} · {text}" if prev["detail"] else _clean_detail(text)


def suggested_prescription_rows(text: str) -> list[dict[str, str]]:
    """Suggest medicine rows when OCR text has recognizable prescription lines."""
    candidates: list[dict[str, str]] = []
    for raw_line in text.splitlines():
        cleaned = _clean_text(raw_line)
        if not cleaned:
            continue
        if candidates and _is_continuation_line(cleaned):
            _merge_continuation(candidates[-1], cleaned)
            continue
        row, _ = _parse_single_line(raw_line)
        if row:
            candidates.append(row)

    rows: list[dict[str, str]] = []
    for row in candidates:
        label = row["label"].strip()
        value = row["value"].strip()
        detail = row["detail"].strip()
        if not label or not value:
            continue
        if len(label) <= 160 and len(value) <= 250 and len(detail) <= 250:
            rows.append({"label": label, "value": value, "detail": detail})
        if len(rows) == 100:
            break
    return rows
