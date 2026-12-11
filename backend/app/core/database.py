import os
from contextlib import asynccontextmanager
from contextvars import ContextVar
from pymongo import MongoClient, monitoring
from types import SimpleNamespace
from . import config  # noqa: F401  (loads backend/.env)


# Handles to the live Mongo database and JWT secret. lifespan() assigns them (and mirrors them onto
# app.state); every route and service reads them from here.
app_state = SimpleNamespace(db=None, secret=None)


def ensure_indexes(db):
    db.users.create_index("email", unique=True)
    db.users.create_index("firebase_uid", unique=True, sparse=True)
    db.profiles.create_index("user_id")
    db.profiles.create_index("viewers")
    db.reports.create_index([("user_id", 1), ("profile_id", 1)])
    db.dose_logs.create_index([("user_id", 1), ("profile_id", 1), ("date", 1)])
    db.medicine_supplies.create_index([("user_id", 1), ("profile_id", 1)])
    db.medicine_plans.create_index([("user_id", 1), ("profile_id", 1)])
    db.medicine_plans.create_index(
        [("profile_id", 1), ("report_id", 1), ("line_index", 1), ("source_version", 1)],
        unique=True, partialFilterExpression={"enabled": True}, name="one_active_plan_per_verified_line",
    )
    db.push_subscriptions.create_index([("profile_id", 1), ("user_id", 1), ("subscription.endpoint", 1)], unique=True)
    db.push_receipts.create_index("expires_at", expireAfterSeconds=0)


# Database time per request, reported in the Server-Timing header.
request_db_time = ContextVar("request_db_time", default=None)


class QueryTimer(monitoring.CommandListener):
    def started(self, event):
        pass

    def succeeded(self, event):
        self._add(event)

    def failed(self, event):
        self._add(event)

    def _add(self, event):
        totals = request_db_time.get()
        if totals is not None:
            totals[0] += 1
            totals[1] += event.duration_micros / 1000


@asynccontextmanager
async def lifespan(app):
    secret = os.getenv("JWT_SECRET", "")
    if len(secret) < 32 or not os.getenv("MONGODB_URI"):
        raise RuntimeError("Configure MONGODB_URI and a JWT_SECRET of at least 32 characters")
    with MongoClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=8000,
                     event_listeners=[QueryTimer()], appname="somoy-api") as client:
        db = client[os.getenv("MONGODB_DB", "somoy")]
        # Building indexes costs a dozen database round trips. On Vercel every cold
        # start would pay for it, so production runs backend/scripts/create_indexes.py once.
        if not os.getenv("VERCEL"):
            ensure_indexes(db)
        app.state.db = db
        app.state.secret = secret
        app_state.db = db
        app_state.secret = secret
        yield
