import re

from ..safety.range_checker import LIMIT_OPERATOR, NUMBER, RANGE_SEPARATOR, UNIT

DIVIDER = r"(?:\s*[|:]\s*|\s+)"
PRINTED_RANGE = rf"(?:{NUMBER}{RANGE_SEPARATOR}{NUMBER}|(?:{LIMIT_OPERATOR})\s*{NUMBER})(?:\s+{UNIT})?"
LAB_FLAG = r"(?:\([HL]\)|\[[HL]\]|[HL↑↓])"
WITH_RANGE = re.compile(
    rf"(?P<label>[^\W\d_][^:|]*?){DIVIDER}"
    rf"(?P<value>{NUMBER}(?:\s+{UNIT})?)(?:{DIVIDER}{LAB_FLAG})?{DIVIDER}"
    rf"(?P<detail>{PRINTED_RANGE})", re.IGNORECASE,
)
VALUE = re.compile(rf"{NUMBER}(?:\s+{UNIT})?")


def suggested_report_rows(text: str) -> list[dict[str, str]]:
    """Suggest transcriptions only when a result has a recognizable layout."""
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if match := WITH_RANGE.fullmatch(line):
            row = match.groupdict()
        else:
            columns = re.split(r"\t+| {2,}|\s*\|\s*", line)
            if len(columns) != 2 or not columns[0] or not columns[0][0].isalpha():
                continue
            if not VALUE.fullmatch(columns[1]):
                continue
            row = {"label": columns[0], "value": columns[1], "detail": ""}
        if row["label"].strip().casefold() in {"age", "patient age", "patient id", "report id", "sample id", "date"}:
            continue
        if len(row["label"]) <= 160 and len(row["value"]) <= 250 and len(row["detail"]) <= 250:
            rows.append(row)
        if len(rows) == 100:
            break
    return rows
