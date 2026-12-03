import unittest
from unittest.mock import MagicMock, patch

from bson import ObjectId

from backend.app.main import app, profile_timeline
from backend.app.services.timeline_service import build_timeline


def document(day, lines, kind="report", status="confirmed"):
    record = {"_id": ObjectId(), "filename": f"{kind}.png", "kind": kind,
              "review": {"recorded_on": day, "lines": lines}}
    if status is not None:
        record["status"] = status
    return record


class TimelineTests(unittest.TestCase):
    def test_lists_confirmed_documents_by_record_date_with_legacy_support(self):
        report = document("2026-09-05", [{"label": "CBC", "value": "Normal"}], status=None)
        prescription = document("2026-10-15", [{"label": "Example medicine", "value": "10 mg"}], kind="prescription")
        draft = document("2026-11-10", [{"label": "Glucose", "value": "500 mg/dL"}], status="extracted")
        invalid = document("invalid", [{"label": "Glucose", "value": "500 mg/dL"}])
        result = build_timeline([report, draft, prescription, invalid])
        self.assertEqual([item["id"] for item in result["documents"]], [str(prescription["_id"]), str(report["_id"])])
        self.assertEqual(result["series"], [])

    def test_compares_matching_measurements_only(self):
        old = document("2026-07-01", [
            {"label": "FBS", "value": "102 mg/dL"},
            {"label": "HbA1c", "value": "6.8%"},
        ])
        recent = document("2026-09-18", [
            {"label": "Fasting blood glucose", "value": "114 mg/dL"},
            {"label": "Fasting blood glucose", "value": "6.3 mmol/L"},
            {"label": "Fasting blood glucose", "value": "112 mg/dL"},
            {"label": "Random blood glucose", "value": "152 mg/dL"},
            {"label": "FBS", "value": "7.8"},
            {"label": "FBS", "value": "< 5 mg/dL"},
        ])
        series = build_timeline([recent, old])["series"]
        self.assertEqual(len(series), 4)
        fasting = series[0]
        self.assertEqual(fasting["date_count"], 2)
        self.assertEqual(fasting["unit"], "mg/dL")
        self.assertEqual([point["value"] for point in fasting["points"]], [102, 114, 112])
        self.assertEqual(fasting["points"][0]["record_id"], str(old["_id"]))
        self.assertIn("6.8%", [point["result"] for group in series for point in group["points"]])

    def test_profile_query_is_scoped_and_excludes_originals(self):
        db = MagicMock()
        db.reports.find.return_value = []
        profile = {"_id": ObjectId(), "user_id": "profile-owner", "access": "viewer"}
        with patch.object(app.state, "db", db, create=True):
            self.assertEqual(profile_timeline(profile), {"documents": [], "series": []})
        query, projection = db.reports.find.call_args.args
        self.assertEqual(query["profile_id"], profile["_id"])
        self.assertEqual(query["user_id"], "profile-owner")
        self.assertIn({"status": "confirmed"}, query["$or"])
        self.assertNotIn("content", projection)
