import unittest
from unittest.mock import MagicMock, patch

from bson import ObjectId
from pydantic import ValidationError

from backend.app.main import RecordReview, app, confirm_record, profile_details
from backend.app.safety.confirmation_gate import review_status


REVIEW = {"recorded_on": "2026-12-01", "lines": [{"label": "Example test", "value": "1"}]}


class ConfirmationGateTests(unittest.TestCase):
    def test_legacy_review_remains_confirmed_and_raw_upload_remains_pending(self):
        self.assertEqual(review_status({"review": REVIEW}), "confirmed")
        self.assertEqual(review_status({}), "pending_review")

    def test_unconfirmed_status_overrides_a_stored_review(self):
        self.assertEqual(review_status({"status": "extracted", "review": REVIEW}), "extracted")
        self.assertEqual(review_status({"status": "pending_review", "review": REVIEW}), "pending_review")
        self.assertEqual(review_status({"status": "confirmed"}), "pending_review")

    def test_profile_hides_unconfirmed_review_details(self):
        profile = {"_id": ObjectId(), "user_id": "owner", "name": "Example"}
        reports = MagicMock()
        reports.find.return_value.sort.return_value = [
            {"_id": ObjectId(), "filename": "draft.pdf", "status": "extracted", "review": REVIEW,
             "extraction": {"text": "Unverified text"}},
            {"_id": ObjectId(), "filename": "reviewed.pdf", "review": REVIEW},
        ]
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            draft, legacy = profile_details(profile)["reports"]
        self.assertEqual(draft["status"], "extracted")
        self.assertIsNone(draft["review"])
        self.assertNotIn("extraction", draft)
        self.assertEqual(legacy["review"]["recorded_on"], REVIEW["recorded_on"])
        self.assertIsNone(legacy["review"]["lines"][0]["range_status"])

    def test_verification_is_required(self):
        for data in (REVIEW, {**REVIEW, "verified_against_original": False}):
            with self.subTest(data=data), self.assertRaises(ValidationError):
                RecordReview.model_validate(data)

    def test_confirmation_writes_review_and_status_together_for_the_owner(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        report_id = ObjectId()
        reports = MagicMock()
        reports.update_one.return_value.matched_count = 1
        review = RecordReview.model_validate({**REVIEW, "verified_against_original": True})
        with patch.object(app.state, "db", MagicMock(reports=reports), create=True):
            self.assertEqual(confirm_record(str(report_id), review, profile), {"confirmed": True})
        query, update = reports.update_one.call_args.args
        self.assertEqual(query["_id"], report_id)
        self.assertEqual(query["profile_id"], profile["_id"])
        self.assertEqual(query["user_id"], profile["user_id"])
        self.assertEqual(update["$set"]["status"], "confirmed")
        self.assertEqual(update["$set"]["review"]["recorded_on"], REVIEW["recorded_on"])
        self.assertIn("extraction", update["$unset"])
