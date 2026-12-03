import json
import unittest
from io import BytesIO
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException

from backend.app.main import app, extract_handwriting
from backend.app.processing.prescription_handwriting import (
    HandwritingUnavailable, handwriting_model, read_prescription_image,
)


class PrescriptionHandwritingTests(unittest.TestCase):
    def test_only_local_models_can_be_enabled(self):
        with patch.dict("os.environ", {"SOMOY_PRESCRIPTION_HANDWRITING_MODEL": "qwen3.5:4b-cloud"}):
            self.assertIsNone(handwriting_model())

    def test_model_preserves_blank_fields_and_omits_empty_rows(self):
        row = {"label": "Example", "value": "", "detail": "", "meal_instruction": ""}
        output = {"message": {"content": json.dumps({"lines": [row, dict.fromkeys(row, "")]})}}
        with patch("backend.app.processing.prescription_handwriting.LOCAL_OLLAMA.open",
                   return_value=BytesIO(json.dumps(output).encode())) as send:
            draft = read_prescription_image(b"fictional image", "qwen3.5:4b")
        self.assertEqual(draft, {"method": "handwriting", "lines": [row]})
        request = send.call_args.args[0]
        self.assertEqual(request.full_url, "http://127.0.0.1:11434/api/chat")
        self.assertIn("images", json.loads(request.data)["messages"][-1])

    def test_rejects_invalid_model_output(self):
        with patch("backend.app.processing.prescription_handwriting.LOCAL_OLLAMA.open",
                   return_value=BytesIO(b'{"message":{"content":"invalid"}}')):
            with self.assertRaises(HandwritingUnavailable):
                read_prescription_image(b"fictional image", "qwen3.5:4b")

    def test_saves_only_unconfirmed_rows_with_owner_and_status_scope(self):
        reports = MagicMock()
        reports.find_one.side_effect = [{"content_type": "image/png"}, {"content": b"fictional"}]
        profile = {"_id": ObjectId(), "user_id": "owner"}
        report_id = ObjectId()
        draft = {"method": "handwriting", "lines": [{"label": "Example", "value": ""}]}
        with (patch.object(app.state, "db", MagicMock(reports=reports), create=True),
              patch("backend.app.main.handwriting_model", return_value="qwen3.5:4b"),
              patch("backend.app.main.read_prescription_image", return_value=draft)):
            self.assertEqual(extract_handwriting(str(report_id), profile), draft)
        scope, update = reports.update_one.call_args.args
        self.assertEqual((scope["_id"], scope["profile_id"], scope["user_id"], scope["kind"]),
                         (report_id, profile["_id"], "owner", "prescription"))
        self.assertNotIn("confirmed", scope["$or"][0]["status"]["$in"])
        self.assertEqual(update, {"$set": {"status": "extracted", "extraction": draft}})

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
