import unittest
from datetime import date, datetime, timedelta
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException
from pydantic import ValidationError

from backend.app.main import app, create_medicine_schedule, log_scheduled_dose, medicine_data, refill_due
from backend.app.services.medicine_schedule import DHAKA, DoseLog, ScheduleForm, adherence, slots, source_version


DAY = date(2026, 12, 3)
NOW = datetime(2026, 12, 3, 12, 0, tzinfo=DHAKA)
REVIEW = {"recorded_on": "2026-12-03", "lines": [{"label": "Synthetic", "value": "Fictional dose"}]}


class MedicineScheduleTests(unittest.TestCase):
    def setUp(self):
        self.profile = {"_id": ObjectId(), "user_id": "owner", "name": "Fictional member"}
        self.record = ObjectId()
        self.plan = {"_id": ObjectId(), "report_id": self.record, "line_index": 0,
                     "source_version": source_version(REVIEW, 0), "starts_on": DAY.isoformat(),
                     "ends_on": (DAY + timedelta(days=2)).isoformat(), "times": ["08:00", "19:00"],
                     "enabled": True, "revision": 0, "supply_total": 2, "refill_at": 1}
        self.payload = {"report_id": str(self.record), "line_index": 0, "source_version": self.plan["source_version"],
                        "starts_on": DAY, "ends_on": DAY, "times": ["08:00"], "verified_times": True}

    def test_verification_time_and_range_are_validated(self):
        for invalid in ({"verified_times": False}, {"times": ["08:00", "08:00"]}, {"times": ["24:00"]},
                        {"ends_on": DAY - timedelta(days=1)}):
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                ScheduleForm.model_validate({**self.payload, **invalid})

    def test_unconfirmed_and_revised_prescriptions_cannot_produce_reminders(self):
        db = MagicMock()
        db.medicine_plans.find.return_value = [self.plan]
        revised = {**REVIEW, "lines": [{"label": "Synthetic", "value": "Revised fictional dose"}]}
        with patch.object(app.state, "db", db, create=True):
            for record in ({"_id": self.record, "status": "extracted", "review": REVIEW},
                           {"_id": self.record, "status": "confirmed", "review": REVIEW, "review_revision": 1},
                           {"_id": self.record, "status": "confirmed", "review": revised}):
                db.reports.find.return_value = [record]
                self.assertEqual(medicine_data(self.profile)[2], [])
                with patch("backend.app.main.clock_now", return_value=NOW), self.assertRaises(HTTPException) as error:
                    create_medicine_schedule(ScheduleForm.model_validate(self.payload), self.profile)
                self.assertEqual(error.exception.status_code, 409)
        db.medicine_plans.insert_one.assert_not_called()

    def test_dhaka_slots_and_adherence_exclude_future_times(self):
        self.assertEqual(slots(self.plan, DAY, NOW), [
            {"at": "08:00", "status": "due"}, {"at": "19:00", "status": "upcoming"},
        ])
        self.assertEqual(adherence([self.plan], NOW), {"taken": 0, "missed": 0, "skipped": 0, "unlogged": 1, "due": 1})
        self.plan["dose_log"] = {DAY.isoformat(): {"08:00": "taken"}}
        self.assertEqual(adherence([self.plan], NOW)["taken"], 1)
        self.assertTrue(refill_due(self.plan, DAY.isoformat()))
        self.plan.update(enabled=False, stopped_at=NOW.isoformat())
        self.assertEqual(slots(self.plan, DAY, NOW), [{"at": "08:00", "status": "taken"}])
        self.assertFalse(refill_due(self.plan, DAY.isoformat()))

    def test_logging_uses_one_atomic_slot_and_refuses_future_doses(self):
        query = {"_id": self.plan["_id"], "revision": 0}
        db = MagicMock()
        db.medicine_plans.update_one.return_value.matched_count = 1
        with (patch.object(app.state, "db", db, create=True),
              patch("backend.app.main.clock_now", return_value=NOW),
              patch("backend.app.main.owned_medicine_plan", return_value=(query, self.plan))):
            dose = DoseLog(on=DAY, at="08:00", status="taken")
            log_scheduled_dose(str(self.plan["_id"]), dose, self.profile)
            with self.assertRaises(HTTPException) as error:
                log_scheduled_dose(
                    str(self.plan["_id"]), DoseLog(on=DAY, at="19:00", status="taken"), self.profile
                )
        self.assertEqual(error.exception.status_code, 422)
        db.medicine_plans.update_one.assert_called_once_with(query, {
            "$set": {"dose_log.2026-12-03.08:00": "taken"}, "$inc": {"revision": 1},
        })
