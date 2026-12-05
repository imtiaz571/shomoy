import base64
import json
import unittest
from io import BytesIO
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException
from PIL import Image
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from backend.app.main import app, extract_handwriting
from backend.app.processing.prescription_handwriting import (
    CHANDRA_MODEL, GEMINI_MODEL, GOOGLE_GEMINI, GOOGLE_VISION, HandwritingCrop, HandwritingUnavailable,
    InvalidHandwritingImage,
    handwriting_model, prepare_prescription_photo,
    read_prescription_image,
)


def prescription_photo() -> bytes:
    photo = Image.new("RGB", (60, 30), "white")
    orientation = photo.getexif()
    orientation[274] = 6
    output = BytesIO()
    photo.save(output, format="JPEG", exif=orientation)
    return output.getvalue()


class PrescriptionHandwritingTests(unittest.TestCase):
    def test_gemini_keeps_an_uncertain_name_without_strength_and_sends_full_photo_by_default(self):
        config = {"VERCEL": "1", "SOMOY_PRESCRIPTION_HANDWRITING_MODEL": GOOGLE_GEMINI,
                  "SOMOY_GEMINI_API_KEY": "fixture-key"}
        row = {"label": "Example Brand", "value": "", "detail": "", "meal_instruction": "",
               "name_uncertain": True}
        content = {"parts": [{"thought": True, "text": "Ignored"}, {"text": json.dumps({"lines": [row]})}]}
        output = {"candidates": [{"finishReason": "STOP", "content": content}]}
        with (patch.dict("os.environ", config, clear=True),
              patch("backend.app.processing.prescription_handwriting.GEMINI_OPENER.open",
                    return_value=BytesIO(json.dumps(output).encode())) as send):
            self.assertEqual(handwriting_model(), GOOGLE_GEMINI)
            draft = read_prescription_image(prescription_photo(), GOOGLE_GEMINI)
        request = send.call_args.args[0]
        self.assertEqual(request.full_url,
                         f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent")
        self.assertEqual(request.get_header("X-goog-api-key"), "fixture-key")
        payload = json.loads(request.data)
        image = payload["contents"][0]["parts"][0]["inlineData"]
        self.assertEqual(image["mimeType"], "image/jpeg")
        with Image.open(BytesIO(base64.b64decode(image["data"]))) as sent_image:
            self.assertEqual(sent_image.size, (30, 60))
        self.assertEqual(draft, {"method": "handwriting", "lines": [row]})

    def test_gemini_rejects_a_truncated_response(self):
        output = b'{"candidates":[{"finishReason":"MAX_TOKENS"}]}'
        with (patch.dict("os.environ", {"SOMOY_GEMINI_API_KEY": "fixture-key"}, clear=True),
              patch("backend.app.processing.prescription_handwriting.GEMINI_OPENER.open",
                    return_value=BytesIO(output)),
              self.assertRaises(HandwritingUnavailable)):
            read_prescription_image(prescription_photo(), GOOGLE_GEMINI)

    def test_google_vision_reads_one_document_and_keeps_key_out_of_url(self):
        config = {"SOMOY_PRESCRIPTION_HANDWRITING_MODEL": GOOGLE_VISION,
                  "SOMOY_GOOGLE_VISION_API_KEY": "fixture-key"}
        output = {"responses": [{"fullTextAnnotation": {"text": "Tab. Example 20 mg\n১+০+১ খাবারের পরে"}}]}
        with (patch.dict("os.environ", config, clear=True),
              patch("backend.app.processing.prescription_handwriting.GOOGLE_VISION_OPENER.open",
                    return_value=BytesIO(json.dumps(output).encode())) as send):
            self.assertEqual(handwriting_model(), GOOGLE_VISION)
            draft = read_prescription_image(prescription_photo(), GOOGLE_VISION,
                                            HandwritingCrop(left=50, top=0, right=100, bottom=75))
        request = send.call_args.args[0]
        self.assertTrue(request.full_url.startswith("https://vision.googleapis.com/v1/images:annotate?fields="))
        self.assertNotIn("fixture-key", request.full_url)
        self.assertEqual(request.get_header("X-goog-api-key"), "fixture-key")
        payload = json.loads(request.data)["requests"]
        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["features"], [{"type": "DOCUMENT_TEXT_DETECTION"}])
        with Image.open(BytesIO(base64.b64decode(payload[0]["image"]["content"]))) as sent_image:
            self.assertEqual((sent_image.format, sent_image.size), ("JPEG", (15, 45)))
        self.assertEqual(draft["lines"], [{"label": "Tab. Example", "value": "20 mg",
                                          "detail": "১+০+১", "meal_instruction": "খাবারের পরে"}])

    def test_google_vision_rejects_per_image_api_errors(self):
        with (patch.dict("os.environ", {"SOMOY_GOOGLE_VISION_API_KEY": "fixture-key"}, clear=True),
              patch("backend.app.processing.prescription_handwriting.GOOGLE_VISION_OPENER.open",
                    return_value=BytesIO(b'{"responses":[{"error":{"code":8}}]}')),
              self.assertRaises(HandwritingUnavailable)):
            read_prescription_image(prescription_photo(), GOOGLE_VISION)

    def test_google_vision_quota_blocks_outbound_read(self):
        reports = MagicMock()
        reports.find_one.side_effect = [{"content_type": "image/png"}, {"content": b"fictional"}]
        usage = MagicMock()
        usage.update_one.side_effect = [DuplicateKeyError("day exists"), MagicMock(matched_count=0, upserted_id=None)]
        profile = {"_id": ObjectId(), "user_id": "owner"}
        with (patch.dict("os.environ", {"VERCEL_ENV": "production"}, clear=True),
              patch.object(app.state, "db", MagicMock(reports=reports, ocr_usage=usage), create=True),
              patch("backend.app.main.handwriting_model", return_value=GOOGLE_VISION),
              patch("backend.app.main.read_prescription_image") as infer,
              self.assertRaises(HTTPException) as error):
            extract_handwriting(str(ObjectId()), profile)
        self.assertEqual(error.exception.status_code, 429)
        self.assertEqual(usage.update_one.call_args.args[0]["count"], {"$lt": 25})
        infer.assert_not_called()
    def test_only_local_models_can_be_enabled(self):
        with patch.dict("os.environ", {"SOMOY_PRESCRIPTION_HANDWRITING_MODEL": "qwen3.5:4b-cloud"}):
            self.assertIsNone(handwriting_model())
        with patch.dict("os.environ", {"SOMOY_PRESCRIPTION_HANDWRITING_MODEL": CHANDRA_MODEL}):
            self.assertEqual(handwriting_model(), CHANDRA_MODEL)

    def test_chandra_uses_local_vision_endpoint_and_parses_ocr_lines(self):
        markup = "<p>Tab. Example (৫০০mg)<br>১+০+১ খাবারের পরে</p><script>Ignore 10 mg</script>"
        output = {"choices": [{"finish_reason": "stop", "message": {"content": markup}}]}
        with patch("backend.app.processing.prescription_handwriting.LOCAL_CHANDRA.open",
                   return_value=BytesIO(json.dumps(output).encode())) as send:
            draft = read_prescription_image(prescription_photo(), CHANDRA_MODEL)
        request = send.call_args.args[0]
        self.assertEqual(request.full_url, "http://127.0.0.1:8001/v1/chat/completions")
        payload = json.loads(request.data)
        self.assertEqual(payload["model"], CHANDRA_MODEL)
        image_url = payload["messages"][0]["content"][0]["image_url"]["url"]
        self.assertTrue(image_url.startswith("data:image/png;base64,"))
        self.assertEqual(draft["text"], "Tab. Example (৫০০mg)\n১+০+১ খাবারের পরে")
        self.assertEqual(draft["lines"], [{"label": "Tab. Example", "value": "৫০০mg",
                                          "detail": "১+০+১", "meal_instruction": "খাবারের পরে"}])

    def test_chandra_rejects_truncated_transcription(self):
        output = {"choices": [{"finish_reason": "length", "message": {"content": "Example 10 mg"}}]}
        with (patch("backend.app.processing.prescription_handwriting.LOCAL_CHANDRA.open",
                    return_value=BytesIO(json.dumps(output).encode())), self.assertRaises(HandwritingUnavailable)):
            read_prescription_image(prescription_photo(), CHANDRA_MODEL)

    def test_hosted_chandra_uses_https_alias_and_server_key(self):
        key = "fixture-key-" * 4
        config = {"VERCEL": "1", "SOMOY_PRESCRIPTION_HANDWRITING_MODEL": CHANDRA_MODEL,
                  "SOMOY_CHANDRA_API_BASE": "https://ocr.example.test/v1/", "SOMOY_CHANDRA_API_KEY": key}
        output = {"choices": [{"finish_reason": "stop", "message": {"content": "<p>Example 10 mg</p>"}}]}
        with (patch.dict("os.environ", config, clear=True),
              patch("backend.app.processing.prescription_handwriting.LOCAL_CHANDRA.open",
                    return_value=BytesIO(json.dumps(output).encode())) as send):
            self.assertEqual(handwriting_model(), CHANDRA_MODEL)
            self.assertEqual(read_prescription_image(prescription_photo(), CHANDRA_MODEL)["lines"][0]["label"], "Example")
        request = send.call_args.args[0]
        self.assertEqual(request.full_url, "https://ocr.example.test/v1/chat/completions")
        self.assertEqual(request.get_header("Authorization"), f"Bearer {key}")
        self.assertEqual(json.loads(request.data)["model"], "chandra")

    def test_vercel_rejects_missing_or_insecure_chandra_configuration(self):
        config = {"VERCEL": "1", "SOMOY_PRESCRIPTION_HANDWRITING_MODEL": CHANDRA_MODEL}
        for base, key in (("", ""), ("https://ocr.example.test/v1", "EMPTY"),
                          ("http://ocr.example.test/v1", "x" * 32),
                          ("https://name@ocr.example.test/v1", "x" * 32),
                          ("https://ocr.example.test/v1?redirect=elsewhere", "x" * 32)):
            with self.subTest(base=base), patch.dict("os.environ", {
                **config, "SOMOY_CHANDRA_API_BASE": base, "SOMOY_CHANDRA_API_KEY": key,
            }, clear=True):
                self.assertIsNone(handwriting_model())

    def test_model_preserves_blank_fields_and_omits_empty_rows(self):
        row = {"label": "Example", "value": "", "detail": "", "meal_instruction": ""}
        output = {"message": {"content": json.dumps({"lines": [row, dict.fromkeys(row, "")]})}}
        with patch("backend.app.processing.prescription_handwriting.LOCAL_OLLAMA.open",
                   return_value=BytesIO(json.dumps(output).encode())) as send:
            draft = read_prescription_image(prescription_photo(), "qwen3.5:4b")
        self.assertEqual(draft, {"method": "handwriting", "lines": [row]})
        request = send.call_args.args[0]
        self.assertEqual(request.full_url, "http://127.0.0.1:11434/api/chat")
        encoded_photo = json.loads(request.data)["messages"][-1]["images"][0]
        with Image.open(BytesIO(base64.b64decode(encoded_photo))) as photo:
            self.assertEqual(photo.size, (30, 60))
            self.assertIsNone(photo.getexif().get(274))

    def test_transparent_pixels_become_white(self):
        output = BytesIO()
        Image.new("RGBA", (4, 4), (0, 0, 0, 0)).save(output, format="PNG")
        with Image.open(BytesIO(prepare_prescription_photo(output.getvalue()))) as photo:
            self.assertEqual(photo.getpixel((0, 0)), (255, 255, 255))

    def test_crop_uses_upright_coordinates(self):
        crop = HandwritingCrop(left=50, top=0, right=100, bottom=75)
        with Image.open(BytesIO(prepare_prescription_photo(prescription_photo(), crop))) as photo:
            self.assertEqual(photo.size, (15, 45))

    def test_rejects_inverted_or_out_of_bounds_crop(self):
        for left, right in ((80, 40), (0, 101)):
            with self.assertRaises(ValidationError):
                HandwritingCrop(left=left, top=0, right=right, bottom=100)

    def test_rejects_corrupt_image_before_inference(self):
        with patch("backend.app.processing.prescription_handwriting.LOCAL_OLLAMA.open") as send:
            with self.assertRaises(InvalidHandwritingImage):
                read_prescription_image(b"\xff\xd8\xff", "qwen3.5:4b")
        send.assert_not_called()

    def test_rejects_invalid_model_output(self):
        with patch("backend.app.processing.prescription_handwriting.LOCAL_OLLAMA.open",
                   return_value=BytesIO(b'{"message":{"content":"invalid"}}')):
            with self.assertRaises(HandwritingUnavailable):
                read_prescription_image(prescription_photo(), "qwen3.5:4b")

    def test_saves_only_unconfirmed_rows_with_owner_and_status_scope(self):
        reports = MagicMock()
        reports.find_one.side_effect = [{"content_type": "image/png"}, {"content": b"fictional"}]
        profile = {"_id": ObjectId(), "user_id": "owner"}
        report_id = ObjectId()
        crop = HandwritingCrop(left=20, top=10, right=90, bottom=65)
        draft = {"method": "handwriting", "lines": [{"label": "Example", "value": ""}], "text": "Example"}
        with (patch.object(app.state, "db", MagicMock(reports=reports), create=True),
              patch("backend.app.main.handwriting_model", return_value="qwen3.5:4b"),
              patch("backend.app.main.read_prescription_image", return_value=draft) as infer):
            self.assertEqual(extract_handwriting(str(report_id), profile, crop), draft)
        infer.assert_called_once_with(b"fictional", "qwen3.5:4b", crop)
        scope, update = reports.update_one.call_args.args
        self.assertEqual((scope["_id"], scope["profile_id"], scope["user_id"], scope["kind"]),
                         (report_id, profile["_id"], "owner", "prescription"))
        self.assertNotIn("confirmed", scope["$or"][0]["status"]["$in"])
        self.assertEqual(update, {"$set": {"status": "extracted", "extraction": {
            "method": "handwriting", "lines": draft["lines"],
        }}})

    def test_confirmed_prescription_is_rejected_before_inference(self):
        reports = MagicMock()
        reports.find_one.return_value = {"content_type": "image/png", "status": "confirmed",
                                         "review": {"recorded_on": "2026-12-03", "lines": [{}]}}
        with (patch.object(app.state, "db", MagicMock(reports=reports), create=True),
              patch("backend.app.main.read_prescription_image") as infer,
              self.assertRaises(HTTPException) as error):
            extract_handwriting(str(ObjectId()), {"_id": ObjectId(), "user_id": "owner"})
        self.assertEqual(error.exception.status_code, 409)
        infer.assert_not_called()
