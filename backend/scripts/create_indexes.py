"""Create the MongoDB indexes SOMOY needs.

The API builds them on startup locally, but skips that on Vercel so cold starts
stay fast. Run this once after deploying a change to the indexes:

    backend/venv/Scripts/python.exe backend/scripts/create_indexes.py
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from dotenv import load_dotenv  # noqa: E402
from pymongo import MongoClient  # noqa: E402

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from backend.app.core.database import ensure_indexes  # noqa: E402


def main():
    if not os.getenv("MONGODB_URI"):
        sys.exit("Set MONGODB_URI, for example in backend/.env")
    with MongoClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=8000) as client:
        ensure_indexes(client[os.getenv("MONGODB_DB", "somoy")])
    print("Indexes are up to date.")


if __name__ == "__main__":
    main()
