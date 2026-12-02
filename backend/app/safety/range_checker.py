import re
from decimal import Decimal


NUMBER = r"[+\-−]?(?:\d+(?:\.\d+)?|\.\d+)"
UNIT = r"(?:[A-Za-zµμ%°][A-Za-zµμ%°/·²³\d^]*|(?:[x×]\s*)?10\^\d+/[A-Za-zµμ]+)"
RANGE_SEPARATOR = r"(?:\s*[-–—−]\s*|\s+to\s+)"
LIMIT_OPERATOR = r"[<>]=?|[≤≥]"
READING = re.compile(rf"({NUMBER})(?:\s+({UNIT}))?")
INTERVAL = re.compile(rf"({NUMBER}){RANGE_SEPARATOR}({NUMBER})(?:\s+({UNIT}))?", re.IGNORECASE)
LIMIT = re.compile(rf"({LIMIT_OPERATOR})\s*({NUMBER})(?:\s+({UNIT}))?")


def decimal(number: str) -> Decimal:
    return Decimal(number.replace("−", "-"))


def same_unit(reading_unit: str | None, range_unit: str | None) -> bool:
    if not range_unit:
        return True
    return bool(reading_unit and reading_unit.replace("μ", "µ") == range_unit.replace("μ", "µ"))


def printed_range_status(result: str, printed_range: str) -> str | None:
    """Compare a number with a range or threshold printed on its own report."""
    reading = READING.fullmatch(result.strip())
    if not reading:
        return None
    number, result_unit = reading.groups()
    value = decimal(number)
    printed_range = printed_range.strip()
    if limit := LIMIT.fullmatch(printed_range):
        operator, threshold, range_unit = limit.groups()
        if not same_unit(result_unit, range_unit):
            return None
        boundary = decimal(threshold)
        if operator in ("<", "<=", "≤"):
            return "above" if value > boundary or (operator == "<" and value == boundary) else "within"
        return "below" if value < boundary or (operator == ">" and value == boundary) else "within"

    interval = INTERVAL.fullmatch(printed_range)
    if not interval:
        return None
    lower_text, upper_text, range_unit = interval.groups()
    if not same_unit(result_unit, range_unit):
        return None
    lower, upper = decimal(lower_text), decimal(upper_text)
    if lower > upper:
        return None
    if value < lower:
        return "below"
    if value > upper:
        return "above"
    return "within"
