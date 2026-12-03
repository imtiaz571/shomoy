import re
from datetime import date
from math import isfinite

from ..safety.confirmation_gate import CONFIRMED, review_status
from ..safety.range_checker import NUMBER, UNIT, decimal
from .report_analysis import comparable_label


MEASUREMENT_ALIASES = {
    "fasting blood glucose": ("fasting blood sugar", "fasting plasma glucose", "fbs", "fpg"),
    "random blood glucose": ("random blood sugar", "random plasma glucose", "rbs", "rpg"),
    "hba1c": ("a1c", "hemoglobin a1c", "haemoglobin a1c"),
    "hemoglobin": ("haemoglobin", "hb", "hgb", "হিমোগ্লোবিন"),
}
CANONICAL_LABELS = {alias: canonical for canonical, aliases in MEASUREMENT_ALIASES.items() for alias in aliases}
CHART_READING = re.compile(rf"({NUMBER})(?:\s*({UNIT}))?")


def measurement(line):
    label = comparable_label(line["label"])
    match = CHART_READING.fullmatch(line["value"].strip())
    if not label or not match:
        return None
    number, unit = match.groups()
    # Unknown units cannot establish whether two readings are comparable.
    if not unit and label not in ("ph", "inr"):
        return None
    value = float(decimal(number))
    if not isfinite(value):
        return None
    return CANONICAL_LABELS.get(label, label), (unit or "").replace("μ", "µ"), value


def build_timeline(records):
    documents = []
    groups = {}
    for record in records:
        if review_status(record) != CONFIRMED:
            continue
        review = record["review"]
        try:
            recorded_on = date.fromisoformat(review["recorded_on"]).isoformat()
        except (TypeError, ValueError):
            continue
        document = {
            "id": str(record["_id"]), "recorded_on": recorded_on,
            "filename": record["filename"], "kind": record.get("kind", "report"),
        }
        documents.append(document)
        if document["kind"] != "report":
            continue
        for line in review["lines"]:
            reading = measurement(line)
            if reading is None:
                continue
            label, unit, value = reading
            group = groups.setdefault((label, unit), {"label": line["label"], "unit": unit, "points": []})
            group["points"].append({
                "record_id": document["id"], "recorded_on": recorded_on,
                "value": value, "result": line["value"],
            })

    for group in groups.values():
        group["points"].sort(key=lambda point: (point["recorded_on"], point["record_id"]))
        group["date_count"] = len({point["recorded_on"] for point in group["points"]})
    series = sorted(groups.values(), key=lambda group: (
        group["date_count"] < 2, comparable_label(group["label"]), group["unit"],
    ))
    documents.sort(key=lambda document: (document["recorded_on"], document["id"]), reverse=True)
    return {"documents": documents, "series": series}
