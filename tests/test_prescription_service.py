import unittest
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException

from backend.app.main import (
    ExtractedText,
    app,
    medicine_schedule,
    prescription_analysis,
    save_extraction,
)
from backend.app.services.prescription_service import (
    analyze_prescription_line,
    build_medicine_schedule,
)


class PrescriptionServiceTests(unittest.TestCase):
    def test_analyzes_bangla_and_english_schedule_and_meal_instructions(self):
        analyzed = analyze_prescription_line({
            "label": "Tab. Sergel",
            "value": "20 mg",
            "detail": "১+০+১ খাবার আগে (14 days)",
        })
        self.assertEqual(analyzed["slots"], ["morning", "night"])
        self.assertEqual(analyzed["meal_instruction"], "before_meal")
        self.assertEqual(analyzed["duration"], "14 days")
        self.assertIn("Morning", analyzed["summary"]["en"])
        self.assertIn("খাবার আগে", analyzed["summary"]["bn"])

    def test_schedule_enforces_confirmation_gate(self):
        confirmed_id = ObjectId()
        records = [
            {
                "_id": ObjectId(),
                "kind": "prescription",
                "filename": "draft.jpg",
                "status": "extracted",
                "review": {
                    "recorded_on": "2026-12-02",
                    "lines": [{"label": "Tab. Draft", "value": "10 mg", "detail": "1+0+1"}],
                },
            },
            {
                "_id": ObjectId(),
                "kind": "report",
                "filename": "lab.pdf",
                "status": "confirmed",
                "review": {
                    "recorded_on": "2026-12-02",
                    "lines": [{"label": "Hemoglobin", "value": "13 g/dL", "detail": "12-16"}],
                },
            },
            {
                "_id": confirmed_id,
                "kind": "prescription",
                "filename": "rx.pdf",
                "status": "confirmed",
                "review": {
                    "recorded_on": "2026-12-01",
                    "lines": [{"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1 after meal"}],
                },
            },
        ]
        result = build_medicine_schedule(records)
        self.assertEqual(len(result["prescriptions"]), 1)
        self.assertEqual(result["prescriptions"][0]["id"], str(confirmed_id))
        slot_names = [group["slot"] for group in result["schedule"]]
        self.assertEqual(slot_names, ["morning", "night"])
        self.assertEqual(result["schedule"][0]["items"][0]["label"], "Tab. Napa")

    def test_save_extraction_supports_pdf_prescriptions_and_suggests_rows(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        report_id = ObjectId()
        reports = MagicMock()
        reports.find_one.return_value = {
            "kind": "prescription",
            "status": "pending_review",
            "content_type": "application/pdf",
        }
        reports.update_one.return_value.matched_count = 1
        payload = ExtractedText(text="1. Tab. Napa 500 mg | 1+0+1 | After meal")
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            draft = save_extraction(str(report_id), payload, profile)
        self.assertEqual(draft["lines"], [
            {"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1", "meal_instruction": "After meal"},
        ])

    def test_analyzes_separate_confirmed_meal_instruction(self):
        analyzed = analyze_prescription_line({
            "label": "Example", "value": "20 mg", "detail": "১+০+১", "meal_instruction": "খাবারের পরে",
        })
        self.assertEqual(analyzed["slots"], ["morning", "night"])
        self.assertEqual(analyzed["meal_instruction"], "after_meal")

    def test_prescription_endpoint_blocks_unconfirmed_and_non_prescriptions(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        reports = MagicMock()
        reports.find_one.return_value = {"kind": "prescription", "status": "extracted"}
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            with self.assertRaises(HTTPException) as error:
                prescription_analysis(str(ObjectId()), profile)
        self.assertEqual(error.exception.status_code, 409)

        reports.find_one.return_value = {"kind": "report", "status": "confirmed"}
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            with self.assertRaises(HTTPException) as error:
                prescription_analysis(str(ObjectId()), profile)
        self.assertEqual(error.exception.status_code, 404)

    def test_medicine_schedule_endpoint_returns_confirmed_schedule(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        reports = MagicMock()
        reports.find.return_value = [{
            "_id": ObjectId(),
            "kind": "prescription",
            "filename": "rx.png",
            "status": "confirmed",
            "review": {
                "recorded_on": "2026-12-01",
                "lines": [{"label": "Tab. Seclo", "value": "20 mg", "detail": "1+0+0 before breakfast"}],
            },
        }]
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            data = medicine_schedule(profile)
        self.assertEqual([g["slot"] for g in data["schedule"]], ["morning"])
        self.assertEqual(data["schedule"][0]["items"][0]["meal_instruction"], "before_meal")
