import unittest
from datetime import timedelta
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException

from backend.app.main import (Member, ProfileShare, app, download_report, grant_profile_viewer, member_fields,
                              owned_profile, profile_details, remove_profile, visible_profile)
from backend.app.services.medicine_schedule import clock_now


class FamilyProfileTests(unittest.TestCase):
    def setUp(self):
        self.uid = str(ObjectId())
        self.viewer = str(ObjectId())
        self.profile = {"_id": ObjectId(), "user_id": self.uid, "name": "Fictional family member"}
        self.db = MagicMock()

    def test_existing_profiles_keep_compatible_optional_fields(self):
        self.assertEqual(member_fields(Member(name="  Fictional  ")), {
            "name": "Fictional", "relationship": "", "date_of_birth": None, "gender": "",
        })
        with self.assertRaises(HTTPException) as error:
            member_fields(Member(name="Fictional", date_of_birth=clock_now().date() + timedelta(days=1)))
        self.assertEqual(error.exception.status_code, 422)

    def test_visibility_and_ownership_queries_are_separate(self):
        self.db.profiles.find_one.side_effect = [self.profile, None]
        with patch.object(app.state, "db", self.db, create=True):
            visible = visible_profile(str(self.profile["_id"]), self.viewer)
            self.assertEqual(visible["access"], "viewer")
            with self.assertRaises(HTTPException) as error:
                owned_profile(str(self.profile["_id"]), self.viewer)
            self.assertEqual(error.exception.status_code, 404)
        visible_filter, owned_filter = (call.args[0] for call in self.db.profiles.find_one.call_args_list)
        self.assertIn({"viewers": self.viewer}, visible_filter["$or"])
        self.assertEqual(owned_filter["user_id"], self.viewer)
        self.assertEqual(owned_filter["archived_at"], {"$exists": False})

    def test_viewer_listing_and_file_access_exclude_unconfirmed_documents(self):
        review = {"recorded_on": "2026-12-03", "lines": [{"label": "Example test", "value": "1"}]}
        draft = {"_id": ObjectId(), "filename": "unverified.png", "status": "extracted", "review": review}
        confirmed = {"_id": ObjectId(), "filename": "confirmed.png", "status": "confirmed", "review": review}
        visible = {**self.profile, "access": "viewer"}
        self.db.reports.find.return_value.sort.return_value = [draft, confirmed]
        self.db.reports.find_one.return_value = draft
        with patch.object(app.state, "db", self.db, create=True):
            self.assertEqual([r["filename"] for r in profile_details(visible)["reports"]], ["confirmed.png"])
            with self.assertRaises(HTTPException) as denied:
                download_report(str(draft["_id"]), None, visible)
        self.assertEqual(denied.exception.status_code, 404)
        self.assertEqual(self.db.reports.find_one.call_args.args[0]["user_id"], self.uid)

    def test_grant_is_owner_scoped_and_removal_revokes_all_grants_atomically(self):
        self.db.users.find_one.return_value = {"_id": ObjectId(self.viewer)}
        self.db.profiles.update_one.return_value.matched_count = 1
        with patch.object(app.state, "db", self.db, create=True):
            grant_profile_viewer(ProfileShare(account_id=self.viewer), self.profile)
            remove_profile(self.profile)
        grant, removal = (call.args for call in self.db.profiles.update_one.call_args_list)
        self.assertEqual(grant[0]["user_id"], self.uid)
        self.assertEqual(grant[1], {"$addToSet": {"viewers": self.viewer}})
        self.assertEqual(removal[0]["archived_at"], {"$exists": False})
        self.assertEqual(removal[1]["$set"]["viewers"], [])
        self.assertIn("archived_at", removal[1]["$set"])

    def test_single_document_query_stays_profile_scoped_and_hides_viewer_drafts(self):
        report_id = ObjectId()
        draft = {"_id": report_id, "filename": "example.png", "status": "extracted"}
        self.db.reports.find.return_value.sort.return_value = [draft]
        profile = {**self.profile, "access": "viewer"}
        with patch.object(app.state, "db", self.db, create=True):
            self.assertEqual(profile_details(profile, record_id=str(report_id))["reports"], [])
        scope = self.db.reports.find.call_args.args[0]
        self.assertEqual(scope, {"_id": report_id, "profile_id": self.profile["_id"], "user_id": self.uid})
