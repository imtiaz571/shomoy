import unittest
from unittest.mock import MagicMock, patch

from bson import ObjectId

from backend.app.main import app, ask_assistant
from backend.app.schemas.ai import AssistantQuestion
from backend.app.services.ai_service import answer_records


def record(label, value, status="confirmed", kind="report"):
    return {"_id": ObjectId(), "status": status, "kind": kind,
            "review": {"recorded_on": "2026-12-01",
                       "lines": [{"label": label, "value": value, "detail": "12–15"}]}}


class RecordAssistantTests(unittest.TestCase):
    def test_bangla_alias_cites_confirmed_record_and_excludes_draft(self):
        confirmed = record("Hemoglobin", "11.2")
        draft = record("Hemoglobin", "777", "extracted")
        legacy = record("Hemoglobin", "13")
        del legacy["status"]
        answer = answer_records("আমার হিমোগ্লোবিন কত?", "bn", [draft, confirmed, legacy])
        self.assertEqual([entry["value"] for entry in answer["entries"]], ["11.2", "13"])
        self.assertEqual(answer["entries"][0]["record_id"], str(confirmed["_id"]))
        self.assertIn("নিম্নসীমা", answer["entries"][0]["comparison"])

    def test_dose_change_requests_and_missing_records(self):
        records = [record("Fictional medicine", "10 mg", kind="prescription")]
        for question, language in [("Should I take fictional medicine?", "en"), ("ডোজ কি বাড়াব?", "bn")]:
            result = answer_records(question, language, records)
            self.assertEqual(result["entries"], [])
            self.assertIn("doctor" if language == "en" else "চিকিৎসকের", result["message"])
        result = answer_records("What was my platelet count?", "en", records)
        self.assertIn("couldn’t find", result["message"])

    def test_suggested_english_and_bangla_queries(self):
        records = [record("Hemoglobin", "11"), record("Fictional medicine", "10 mg", kind="prescription")]
        cases = [("Show the latest results", "en", "report"), ("List confirmed medicines", "en", "prescription"),
                 ("সর্বশেষ রিপোর্ট দেখান", "bn", "report"), ("যাচাই করা ওষুধ দেখান", "bn", "prescription")]
        for question, language, kind in cases:
            with self.subTest(question=question):
                result = answer_records(question, language, records)
                self.assertEqual([entry["kind"] for entry in result["entries"]], [kind])
        for question, language in [("What should I ask my doctor?", "en"),
                                   ("চিকিৎসকের কাছে কী জিজ্ঞেস করব?", "bn")]:
            self.assertEqual(len(answer_records(question, language, records)["doctor_questions"]), 3)

    def test_profile_query_projects_only_review_fields_and_filters_owner(self):
        db = MagicMock()
        db.reports.find.return_value.sort.return_value = [record("Hemoglobin", "12")]
        profile = {"_id": ObjectId(), "user_id": "profile-owner", "access": "viewer"}
        with patch.object(app.state, "db", db, create=True):
            self.assertEqual(len(ask_assistant(AssistantQuestion(question="Hb"), profile)["entries"]), 1)
        query, projection = db.reports.find.call_args.args
        self.assertEqual(query["profile_id"], profile["_id"])
        self.assertEqual(query["user_id"], profile["user_id"])
        self.assertIn({"status": "confirmed"}, query["$or"])
        self.assertEqual(set(projection), {"kind", "review", "status"})
