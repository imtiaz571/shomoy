import base64
import os
from binascii import Error as Base64Error
from io import BytesIO

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, ImageOps


class DocumentKeyError(Exception):
    pass


def document_thumbnail(data):
    try:
        with Image.open(BytesIO(data), formats=("JPEG", "PNG")) as photo:
            if photo.width * photo.height > 24_000_000 or getattr(photo, "is_animated", False):
                return None
            photo = ImageOps.exif_transpose(photo)
            photo.thumbnail((360, 480), Image.Resampling.LANCZOS)
            photo = photo.convert("RGBA")
            background = Image.new("RGB", photo.size, "white")
            background.paste(photo, mask=photo.getchannel("A"))
            output = BytesIO()
            background.save(output, "JPEG", quality=84, optimize=True)
            return output.getvalue()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        return None


def image_size(data):
    with Image.open(BytesIO(data)) as photo:
        return [photo.width, photo.height]


def document_cipher():
    value = os.getenv("SOMOY_DOCUMENT_KEY", "").strip()
    if not value:
        return None
    try:
        key = base64.b64decode(value, altchars=b"-_", validate=True)
        if len(key) != 32:
            raise ValueError("AES-256 requires a 32-byte key")
        return AESGCM(key)
    except (ValueError, Base64Error) as error:
        raise DocumentKeyError from error


def stored_document(content, record_id):
    cipher = document_cipher()
    if cipher is None:
        return {"content": content}
    nonce = os.urandom(12)
    encrypted = cipher.encrypt(nonce, content, str(record_id).encode("ascii"))
    return {"content": encrypted, "content_nonce": nonce}


def open_document(record, record_id):
    content = record.get("content")
    if "content_nonce" not in record:
        return content
    cipher = document_cipher()
    if cipher is None:
        raise DocumentKeyError
    try:
        return cipher.decrypt(record["content_nonce"], content, str(record_id).encode("ascii"))
    except (InvalidTag, ValueError, TypeError) as error:
        raise DocumentKeyError from error
