from ..processing.prescription_handwriting import GOOGLE_GEMINI, IMAGE_TYPES


def can_read_document(kind, mime, model):
    """Gemini reads every report and prescription, photo or PDF. The older readers (Cloud Vision, local
    models) only ever read prescription photos."""
    if model == GOOGLE_GEMINI:
        return mime in IMAGE_TYPES or mime == "application/pdf"
    return bool(model) and kind == "prescription" and mime in IMAGE_TYPES
