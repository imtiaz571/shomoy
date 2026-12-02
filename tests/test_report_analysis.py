import unittest
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException

from backend.app.main import app, report_analysis
from backend.app.services.report_analysis import analyze_line


class ReportAnalysisTests(unittest.TestCase):
    def test_known_test_has_bilingual_description_and_printed_range_comparison(self):
        result = analyze_line({"label": " HbA1c ", "value": "8 %", "detail": "< 5 %"})
        self.assertEqual(result["range_status"], "above")
        self.assertIn("চিনি", result["description"]["bn"])
        self.assertIn("blood sugar", result["description"]["en"])
        self.assertIn("upper limit", result["comparison"]["en"])
        self.assertTrue(result["description"]["source"].startswith("https://medlineplus.gov/"))

    def test_unknown_test_with_missing_range_does_not_get_an_invented_explanation(self):
        result = analyze_line({"label": "Unknown test", "value": "99 mg/L", "detail": ""})
        self.assertIsNone(result["description"])
        self.assertIsNone(result["range_status"])
        self.assertIn("No printed range", result["comparison"]["en"])

    def test_analysis_endpoint_blocks_unconfirmed_rows(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        reports = MagicMock()
        reports.find_one.return_value = {"kind": "report", "status": "extracted"}
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            with self.assertRaises(HTTPException) as error:
                report_analysis(str(ObjectId()), profile)
        self.assertEqual(error.exception.status_code, 409)
