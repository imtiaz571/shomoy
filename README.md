# Somoy

Somoy is a family health records app. It supports email sign-in, separate family member profiles, document upload and review, timelines, medicine records, and keyword search across confirmed entries.

The static frontend lives in `frontend/`. The FastAPI entry point is `main.py`, which serves the pages and the `/api` routes on the same origin. MongoDB stores accounts, family members, and documents.

## Run locally

1. Create a Python virtual environment and install `requirements.txt`.
2. Copy `backend/.env.example` to `backend/.env`. Set `MONGODB_URI` and a random `JWT_SECRET` of at least 32 characters. Set `MONGODB_DB` if you want a database name other than `somoy`.
3. Run the following from the repository root.

   ```sh
   python -m uvicorn main:app --reload
   ```

4. Open [Somoy locally](http://127.0.0.1:8000/).

## Deploy to Vercel

1. Import the repository into Vercel. Use the repository root and the **FastAPI** framework preset.
2. Add `MONGODB_URI` and `JWT_SECRET` under **Settings → Environment Variables** for the environments you plan to deploy. Add `MONGODB_DB` if needed. The MongoDB instance must be reachable from Vercel. Keep these values in the dashboard or your ignored local env file.
3. Deploy. Open the deployment URL to sign in. Uploads accept PDF, JPEG, and PNG files up to 4 MB. The app reads larger originals uploaded by older versions in smaller requests.

[Vercel FastAPI guide](https://vercel.com/docs/frameworks/backend/fastapi) · [Environment variables](https://vercel.com/docs/environment-variables) · [Function payload limits](https://vercel.com/docs/functions/limitations)
