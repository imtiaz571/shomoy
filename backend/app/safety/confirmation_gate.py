PENDING_REVIEW = "pending_review"
EXTRACTED = "extracted"
CONFIRMED = "confirmed"


def review_status(record):
    """Recognize records reviewed before the explicit status field was added."""
    review = record.get("review")
    has_review = bool(review and review.get("recorded_on") and review.get("lines"))
    status = record.get("status", CONFIRMED if has_review else PENDING_REVIEW)
    if status == CONFIRMED and has_review:
        return CONFIRMED
    return EXTRACTED if status == EXTRACTED else PENDING_REVIEW
