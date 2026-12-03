import unittest
from datetime import datetime
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException

from backend.app.main import app, log_medicine_dose, medicine_schedule, update_medicine_supply
from backend.app.schemas.medicine import DoseLogRequest, SupplyUpdateRequest
from backend.app.services.medicine_service import (
    build_medicine_dashboard,
    record_dose_log,
    upsert_medicine_supply,
)
from backend.app.utils.time_utils import DHAKA_TZ


class MedicineServiceTests(unittest.TestCase):
    def test_dashboard_computes_adherence_reminders_and_refill_alerts_for_confirmed_only(self):
        confirmed_id = ObjectId()
        unconfirmed_id = ObjectId()
        now = datetime(2026, 12, 3, 8, 15, tzinfo=DHAKA_TZ)
        records = [
            {
                "_id": unconfirmed_id,
                "kind": "prescription",
                "filename": "draft.png",
                "status": "extracted",
                "review": {
                    "recorded_on": "2026-12-03",
                    "lines": [{"label": "Tab. Unconfirmed", "value": "10 mg", "detail": "1+0+1"}],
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
        dose_logs = [{
            "prescription_id": str(confirmed_id),
            "medicine_key": "tab. napa",
            "slot": "morning",
            "date": "2026-12-03",
            "status": "taken",
            "logged_at": "2026-12-03T08:05:00+06:00",
        }]
        supplies = [
            {
                "prescription_id": str(unconfirmed_id),
                "medicine_key": "tab. unconfirmed",
                "label": "Tab. Unconfirmed",
                "remaining_units": 0,
                "refill_threshold": 5,
                "unit_label": "tablets",
            },
            {
                "prescription_id": str(confirmed_id),
                "medicine_key": "tab. napa",
                "label": "Tab. Napa",
                "remaining_units": 3,
                "refill_threshold": 5,
                "unit_label": "tablets",
            },
        ]

        dashboard = build_medicine_dashboard(records, dose_logs, supplies, target_date="2026-12-03", now=now)
        self.assertEqual(dashboard["adherence"], {
            "total": 2,
            "taken": 1,
            "missed": 0,
            "skipped": 0,
            "pending": 1,
            "rate_percent": 50,
        })
        self.assertEqual(len(dashboard["reminders"]), 1)
        self.assertEqual(dashboard["reminders"][0]["slot"], "night")
        self.assertEqual(dashboard["reminders"][0]["state"], "upcoming")
        self.assertEqual(len(dashboard["refill_alerts"]), 1)
        self.assertEqual(dashboard["refill_alerts"][0]["label"], "Tab. Napa")
        self.assertEqual(dashboard["refill_alerts"][0]["severity"], "low")

    def test_overdue_and_due_now_windows_in_dhaka_time(self):
        rx_id = ObjectId()
        now = datetime(2026, 12, 3, 13, 10, tzinfo=DHAKA_TZ)
        records = [{
            "_id": rx_id,
            "kind": "prescription",
            "filename": "rx.jpg",
            "status": "confirmed",
            "review": {
                "recorded_on": "2026-12-01",
                "lines": [{"label": "Tab. Seclo", "value": "20 mg", "detail": "1+1+1 before meal"}],
            },
        }]
        dashboard = build_medicine_dashboard(records, [], [], target_date="2026-12-03", now=now)
        states = {item["slot"]: item["state"] for item in dashboard["reminders"]}
        self.assertEqual(states, {"morning": "overdue", "noon": "due_now", "night": "upcoming"})

    def test_record_dose_log_adjusts_supply_only_on_taken_transitions(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        rx_id = ObjectId()
        record = {
            "_id": rx_id,
            "kind": "prescription",
            "status": "confirmed",
            "review": {
                "recorded_on": "2026-12-01",
                "lines": [{"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1"}],
            },
        }
        line = record["review"]["lines"][0]
        db = MagicMock()
        db.dose_logs.find_one.return_value = None
        db.medicine_supplies.find_one.return_value = {"remaining_units": 4}

        result = record_dose_log(db, profile, record, line, "morning", "taken", target_date="2026-12-03")
        self.assertEqual(result["status"], "taken")
        self.assertEqual(db.medicine_supplies.update_one.call_args.args[1]["$set"]["remaining_units"], 3)

        # Repeating "taken" does not decrement supply a second time
        db.medicine_supplies.update_one.reset_mock()
        db.dose_logs.find_one.return_value = {"status": "taken"}
        db.medicine_supplies.find_one.return_value = {"remaining_units": 3}
        record_dose_log(db, profile, record, line, "morning", "taken", target_date="2026-12-03")
        db.medicine_supplies.update_one.assert_not_called()

        # Switching from "taken" to "missed" restores supply by 1
        record_dose_log(db, profile, record, line, "morning", "missed", target_date="2026-12-03")
        self.assertEqual(db.medicine_supplies.update_one.call_args.args[1]["$set"]["remaining_units"], 4)

    def test_dose_and_supply_endpoints_block_unconfirmed_prescriptions(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        rx_id = ObjectId()
        db = MagicMock()
        db.reports.find_one.return_value = {
            "_id": rx_id,
            "kind": "prescription",
            "status": "extracted",
            "review": {
                "recorded_on": "2026-12-01",
                "lines": [{"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1"}],
            },
        }
        dose_req = DoseLogRequest(prescription_id=str(rx_id), label="Tab. Napa", slot="morning", status="taken")
        supply_req = SupplyUpdateRequest(prescription_id=str(rx_id), label="Tab. Napa", remaining_units=5)

        with patch.object(app.state, "db", db, create=True):
            with self.assertRaises(HTTPException) as dose_err:
                log_medicine_dose(dose_req, profile)
            self.assertEqual(dose_err.exception.status_code, 409)

            with self.assertRaises(HTTPException) as supply_err:
                update_medicine_supply(supply_req, profile)
            self.assertEqual(supply_err.exception.status_code, 409)

    def test_dose_and_supply_endpoints_and_schedule_work_for_confirmed_prescriptions(self):
        profile = {"_id": ObjectId(), "user_id": "owner"}
        rx_id = ObjectId()
        confirmed_record = {
            "_id": rx_id,
            "kind": "prescription",
            "filename": "rx.pdf",
            "status": "confirmed",
            "review": {
                "recorded_on": "2026-12-01",
                "lines": [{"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1"}],
            },
        }
        db = MagicMock()
        db.reports.find_one.return_value = confirmed_record
        db.reports.find.return_value = [confirmed_record]
        db.dose_logs.find.return_value = []
        db.dose_logs.find_one.return_value = None
        db.medicine_supplies.find.return_value = []
        db.medicine_supplies.find_one.return_value = None

        with patch.object(app.state, "db", db, create=True):
            sched = medicine_schedule(day=None, profile=profile)
            self.assertEqual(sched["adherence"]["total"], 2)

            dose_res = log_medicine_dose(
                DoseLogRequest(prescription_id=str(rx_id), label="Tab. Napa", slot="morning", status="taken"),
                profile,
            )
            self.assertEqual(dose_res["status"], "taken")

            supply_res = update_medicine_supply(
                SupplyUpdateRequest(
                    prescription_id=str(rx_id),
                    label="Tab. Napa",
                    remaining_units=0,
                    refill_threshold=5,
                    unit_label="tablets",
                ),
                profile,
            )
            self.assertTrue(supply_res["needs_refill"])
            self.assertEqual(supply_res["remaining_units"], 0)
