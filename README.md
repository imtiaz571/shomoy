# SOMOY — AI-Powered Family Healthcare Assistant

> **Making healthcare easier to understand, manage, and remember.**

SOMOY is an AI-powered platform that helps families in Bangladesh understand medical reports, manage medicines, organise health records, and take better care of their loved ones.

Users upload medical reports and prescriptions, receive simple explanations in **Bangla**, verify the extracted information, and track health over time — all in one place, with separate profiles for each family member.

> ⚠️ **Medical disclaimer:** SOMOY does **not** diagnose diseases and does **not** recommend or change medicine doses. It explains and organises information from your own reports and prescriptions. Always consult a qualified doctor for medical decisions.

## A Day With SOMOY

A caregiver in Dhaka looks after her father, who has diabetes and high blood pressure. His reports and prescriptions exist only on paper, scattered across clinic visits.

With SOMOY she:

1. Opens her father's profile on the **Family Dashboard** and sees today's medicines and whether morning doses were taken.
2. Uploads a photo of his latest **blood test report**. SOMOY reads the values, compares each one with the normal range printed on that report, highlights the one outside its range, and explains it in simple Bangla — not medical jargon.
3. Uploads his new **prescription photo**. SOMOY reads the medicine names, doses, timing, and before/after-food instructions — then waits. Nothing is saved until she checks every medicine against the paper prescription and confirms it.
4. From that confirmed prescription, SOMOY builds his **daily medicine schedule** with reminders and refill alerts.
5. Months later, she opens the **Health Timeline** and sees his blood glucose results from several reports side by side in a chart, and asks the **AI Assistant** — in Bangla or English — a question that it answers only from his confirmed records, and uses it to prepare questions for his next doctor visit.

That flow — *paper → photo → verified digital record → reminders, timeline, and record-based answers* — is the whole product. Every feature in this repository exists to serve it.

---

## Table of Contents

- [A Day With SOMOY](#a-day-with-somoy)
- [The Problem](#the-problem)
- [Who It's For](#who-its-for)
- [Features](#features)
- [How It Works](#how-it-works)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Safety & Privacy](#safety--privacy)
- [Demo Flow](#demo-flow)
- [Development Plan](#development-plan)
- [Team](#team)
- [Build Order](#build-order-from-the-somoy-development-plan)
- [Working on SOMOY](#working-on-somoy-team-rules)
- [License & Use](#license--use)

---

## The Problem

In Bangladesh, many people still depend on paper medical reports and handwritten prescriptions:

- Medical reports contain technical terms and numbers patients may not understand.
- Handwritten prescriptions can be difficult to read, and patients may forget when to take medicines.
- Caregivers often manage multiple reports and prescriptions for several family members.
- Paper reports are difficult to organise and compare over time.

## Who It's For

- **Family caregivers** — managing healthcare for parents, children, or other family members.
- **Patients with long-term conditions** — e.g. diabetes or high blood pressure, who need regular monitoring.
- **Rural and semi-urban families** — who need clear, simple Bangla explanations of medical information.

## Features

### A. Medical Report Analyzer
Upload a photo or scan of a report. SOMOY extracts test results, organises them, explains medical terms in simple Bangla, and highlights values outside the normal range stated on the report.

### B. Prescription Reader
Reads printed or handwritten prescriptions and attempts to identify medicine names, doses, timing, and instructions (e.g. before / after meals). **Users review and correct the extracted information before it is saved.**

**Google Cloud Vision** can read handwriting without a GPU host. Enable the [Cloud Vision API](https://console.cloud.google.com/apis/library/vision.googleapis.com) in a dedicated Google Cloud project with billing enabled. Create an API key restricted to Cloud Vision, then set `SOMOY_PRESCRIPTION_HANDWRITING_MODEL=google-cloud-vision` and `SOMOY_GOOGLE_VISION_API_KEY` as backend environment variables. On Vercel, store the key as a secret and redeploy. Use a fictional JPEG or PNG prescription to verify the setup first. Google lists Bengali handwriting as experimental, so confirm each extracted field against the original. [Google language support](https://docs.cloud.google.com/vision/docs/languages#handwriting-scripts)

**Google Gemini** reads the image directly and returns one suggestion per readable medicine name, including names with an unclear strength. The review screen flags inferred spellings. Set `SOMOY_PRESCRIPTION_HANDWRITING_MODEL=google-gemini` and store `SOMOY_GEMINI_API_KEY` as a backend secret before redeploying. The reader uses Gemini 3.5 Flash-Lite and caps requests at 25 per UTC day on Vercel production and five elsewhere. Test with fictional images. Google requires paid API service for sensitive data and prohibits clinical practice and medical advice. [Gemini API terms](https://aistudio.google.com/docs/terms)

SOMOY limits Google Cloud Vision attempts to 25 per UTC day in production and 5 per UTC day per test database. Use one production database and one test database with this Google project to keep SOMOY below Google's first 1,000 free document OCR units per month. Other usage under the billing account can still produce charges. [Cloud Vision pricing](https://cloud.google.com/vision/pricing)

For a local **Chandra OCR 2** test, run the following on a GPU host that also runs FastAPI. See [Datalab's Chandra setup guide](https://github.com/datalab-to/chandra#vllm-server-optional).

```bash
vllm serve datalab-to/chandra-ocr-2 --host 127.0.0.1 --port 8001 --max-model-len 8192
```

Set `SOMOY_PRESCRIPTION_HANDWRITING_MODEL=datalab-to/chandra-ocr-2` in `backend/.env` and restart FastAPI. For Qwen instead, run Ollama on the same host bound to loopback with `OLLAMA_NO_CLOUD=1`, pull `qwen3.5:4b` or `qwen3.5:9b`, and use that tag as the environment value.

On an unconfirmed JPEG or PNG prescription, open **Select the medicine area** and frame the handwritten rows with their instructions, then choose **Read handwriting**. Check suggestions against the original before confirming. Chandra also shows its transcription for the current review. Printed text and scanned PDFs use browser OCR. For Vercel, use the [always-on Chandra deployment](backend/deploy/chandra/README.md) to connect FastAPI to a GPU host over authenticated HTTPS.

### C. Smart Medicine Reminder
Builds a daily medicine schedule from a verified prescription. View medicines, mark doses as taken, track adherence, and get refill alerts. Optional browser notifications alert you when scheduled doses are due while the selected family member’s Medicines page remains open; permission is requested only after you choose to enable them.

### D. Family Healthcare Management
Create profiles for family members and manage their healthcare information in a shared account, with access permissions so each person only sees what they are allowed to see.

### E. AI Healthcare Assistant
Answers questions about uploaded and **confirmed** records, explains medical information in Bangla or English, and helps users prepare questions for their doctor. It does not diagnose or recommend changing doses.

### F. Health Timeline
Organises reports and prescriptions by date. Compare results from different dates and view changes in measurements — such as blood glucose over several months — with charts.

Open **Health timeline** and select a family member. Choose a measurement to see its readings and source reports over time. Use the document filter to show only reports or prescriptions. The timeline uses confirmed records and plots readings in their recorded units. For a local PHP preview, run `npm ci` and `npm run prepare:timeline` to prepare the chart asset.

## How It Works

1. The user uploads a medical report or prescription.
2. SOMOY reads the document (OCR + image processing) and extracts the information.
3. AI organises the information and provides a simple explanation.
4. The user checks and corrects the information if needed.
5. After confirmation, the information is saved to the health record.
6. Confirmed information is used for reminders, health tracking, and AI assistance.

## Tech Stack

| Component | Technology |
|---|---|
| Backend | FastAPI (Python) |
| Database | MongoDB (via PyMongo) |
| Web layer | PHP 8, Bootstrap 5, vanilla JavaScript, Chart.js |
| Report Processing | OpenCV, Tesseract OCR |
| AI Processing | Gemini 2.5 Flash |
| Authentication | JWT |
| Charts & Health Tracking | Chart.js |
| Medicine Reminders | APScheduler |

## System Architecture

SOMOY is split into four layers because of one specific risk: OCR and AI can misread a handwritten prescription or a report value. So extraction (`processing/`) is kept separate from use (`services/`), and `safety/` sits between them — no extracted value reaches a reminder, a chart, or an AI answer without passing the confirmation gate and, for reports, the range checker:

```text
┌─────────────┐      ┌──────────────────┐      ┌─────────────────┐
│ PHP Web App │─────▶│  FastAPI Backend │─────▶│    MongoDB      │
│ HTML /      │ JWT  │  Auth · Profiles │      │  Users · Family │
│ Bootstrap / │◀─────│  Reports · Meds  │      │  Reports · Meds │
│ JS / Chart.js│      │  Timeline · AI   │      │  Reminders      │
└─────────────┘      └────────┬─────────┘      └─────────────────┘
                              │
                 ┌────────────┴────────────┐
                 ▼                         ▼
        ┌─────────────────┐       ┌─────────────────┐
        │ OCR Pipeline    │       │  AI Processing  │
        │ OpenCV +        │       │  Gemini 2.5     │
        │ Tesseract OCR   │       │  Flash          │
        └─────────────────┐       └─────────────────┘
                              │
                              ▼
                     ┌─────────────────┐
                     │  APScheduler    │
                     │  Medicine       │
                     │  Reminders      │
                     └─────────────────┘
```

## Project Structure

```text
somoy/
│
├── README.md
├── SRS.md                       # Software Requirements Specification
├── ENGINEERING_PLAN.md          # Architecture, structure & timeline in detail
├── .gitignore                   # .env, venv/, uploads/, __pycache__/
│
├── backend/
│   ├── requirements.txt         # fastapi, uvicorn, pymongo,
│   │                            # python-jose, passlib, opencv-python,
│   │                            # pytesseract, google-generativeai,
│   │                            # apscheduler, python-multipart, pydantic
│   ├── .env.example             # MONGODB_URI, JWT_SECRET, GEMINI_API_KEY
│   ├── run.py                   # Uvicorn entry point
│   │
│   └── app/
│       ├── main.py              # App factory, router registration, CORS,
│       │                        # scheduler start-up
│       ├── core/
│       │   ├── config.py        # Settings from .env (single source)
│       │   ├── database.py      # MongoDB client, get_db(), index setup
│       │   ├── security.py      # Password hashing, JWT create/verify
│       │   └── dependencies.py  # get_current_user
│       │
│       ├── models/              # Pydantic document models (MongoDB collections)
│       │   ├── user.py          # User
│       │   ├── profile.py       # FamilyProfile
│       │   ├── report.py        # Report (results embedded as an array)
│       │   ├── prescription.py  # Prescription (medicines embedded as an array)
│       │   └── medicine.py      # MedicineSchedule, DoseLog
│       │
│       ├── schemas/             # Pydantic request/response — the API contract
│       │   ├── auth.py
│       │   ├── profile.py
│       │   ├── report.py        # Incl. extracted-result & confirm payloads
│       │   ├── prescription.py
│       │   ├── medicine.py
│       │   └── ai.py
│       │
│       ├── api/                 # Thin routers — one file per resource
│       │   ├── auth.py          # POST /api/auth/register, /api/auth/login
│       │   ├── profiles.py      # CRUD /profiles
│       │   ├── reports.py       # POST /reports/upload, /{id}/confirm
│       │   ├── prescriptions.py # POST /prescriptions/upload, /{id}/confirm
│       │   ├── medicines.py     # GET /medicines/schedule, POST /dose/{id}/taken
│       │   ├── timeline.py      # GET /timeline/{profile_id}
│       │   └── ai.py            # POST /ai/ask
│       │
│       ├── services/            # Business logic — no HTTP code in here
│       │   ├── profile_service.py
│       │   ├── report_service.py        # Upload → extract → confirm flow
│       │   ├── prescription_service.py
│       │   ├── medicine_service.py      # Schedule from CONFIRMED prescription
│       │   ├── reminder_service.py      # APScheduler jobs, refill logic
│       │   ├── timeline_service.py      # Chronological view + chart series
│       │   └── ai_service.py            # Prompts from confirmed records only
│       │
│       ├── processing/          # Pure input → structured output
│       │   ├── image_preprocess.py    # OpenCV: resize, denoise, threshold
│       │   ├── ocr_service.py         # Tesseract wrapper (eng + ben)
│       │   ├── report_parser.py       # Raw text → test/value/unit/range rows
│       │   ├── prescription_parser.py # Raw text → medicine/dose/timing rows
│       │   └── gemini_client.py       # Gemini 2.5 Flash calls, retry handling
│       │
│       ├── safety/              # Small, testable, never bypassed
│       │   ├── range_checker.py       # Value vs. range PRINTED on the report
│       │   ├── confirmation_gate.py   # Blocks unconfirmed data from
│       │   │                          # reminders / timeline / AI
│       │   └── ai_guardrails.py       # No-diagnosis / no-dose-change rules
│       │
│       └── utils/
│           ├── file_storage.py  # Save uploads under uploads/<profile_id>/
│           └── time_utils.py    # Dose times, dates (Asia/Dhaka)
│
├── frontend/                    # PHP pages and shared includes
│   ├── index.php               # Landing + login/register
│   ├── includes/                # Shared PHP layout, navigation and API configuration
│   ├── medicines.php           # Medicine schedule and dose tracking
│   ├── dashboard.php           # Family dashboard, today's medicines
│   ├── profile.php             # One family member: schedule + progress
│   ├── upload-report.php       # Upload → extracted results → VERIFY screen
│   ├── upload-prescription.php # Upload → extracted medicines → VERIFY screen
│   ├── report-view.php         # Results, abnormal highlights, Bangla explanation
│   ├── timeline.php            # History + Chart.js comparison charts
│   ├── ai-assistant.php        # Chat grounded in confirmed records
│   └── assets/
│       ├── css/app.css          # Bootstrap overrides only
│       └── js/
│           ├── api.js           # One fetch wrapper: base URL + JWT header
│           ├── auth.js
│           ├── dashboard.js
│           ├── verify.js        # Shared verification UI
│           ├── timeline.js      # Chart.js setup
│           └── ai.js
│
├── database/
│   ├── init_db.js               # MongoDB collections + indexes
│   │                            # (user_id, profile_id, status)
│   └── seed_demo.js             # Demo family & sample data — fictional only,
│                                # never real patient data (run with mongosh)
│
├── uploads/                     # .gitignored — uploaded images at runtime
│
├── tests/
│   ├── test_auth.py
│   ├── test_range_checker.py        # Safety: highest-priority tests
│   ├── test_confirmation_gate.py
│   ├── test_report_parser.py
│   └── fixtures/                    # Sample OCR text & report images
│
└── docs/
    ├── api-contract.md          # Agreed endpoints + payloads
    └── demo-script.md           # The 4-step final demo, with fallback data
```

**How the layers fit together:** `api/` routes only validate and delegate → `services/` hold the business logic → `processing/` turns images into structured data → `safety/` gates everything before it can be used. Extracted data carries `status: extracted` until a user confirms it (`status: confirmed`) — only confirmed records feed reminders, the timeline, and the AI assistant. See `ENGINEERING_PLAN.md` for ownership by developer and the full rationale.

## Getting Started

### Prerequisites

- Python 3.11+
- MongoDB (local install or a free MongoDB Atlas cluster)
- Tesseract OCR (installed on your system, with Bangla + English language data if you plan to OCR Bangla text)
- A Gemini API key

### Installation

```bash
# 1. Clone this repository and enter it
git clone <url-of-this-repository>
cd somoy

# 2. Set up the backend
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

# 3. Configure environment
cp .env.example .env
# Edit .env: set MONGODB_URI, a long random JWT_SECRET, and your GEMINI_API_KEY

# 4. Make sure MongoDB is running locally (or your Atlas URI is set in .env)
# No schema creation needed — collections and indexes are created on first use /
# by the app's startup initialisation.

# 5. Run the server
uvicorn app.main:app --reload
```

From the repository root, serve the PHP frontend with `php -S 127.0.0.1:8080 -t frontend api/site.php` and open `http://127.0.0.1:8080` to register a caregiver account. On Windows with XAMPP, use `C:\xampp\php\php.exe` if PHP is missing from PATH.

For local OCR, run `npm ci` and `npm run prepare:ocr` from the repository root. Vercel's build copies the same OCR engine and language files into its public output. The review screen reads JPEG and PNG files and scanned PDFs of up to eight pages. Recognition runs in the browser and saves its text as an unverified draft. Check suggested rows against the original or enter them manually. After confirmation, the report view shows simple Bangla and English descriptions for common tests and compares numbers only against the report's own printed limits. Prescription review suggests medicine names, doses or strengths, timing, and meal instructions when recognized, with the OCR text available alongside the original.

Under **Medicines**, select a medicine from a confirmed prescription and enter its schedule dates and exact times in Dhaka time. The dashboard and Medicines page refresh in-app reminders while open. Mark each due dose as taken, missed, or skipped to update the seven-day record. If you enter the number of doses on hand and a refill threshold, a refill alert appears when the recorded balance reaches that threshold.

The free-tier demo delivers reminders in the open dashboard or Medicines page. Background delivery when the site is closed requires separate scheduling and notification infrastructure.

On the household dashboard, add or edit family profiles and optionally record their relationship, date of birth, and gender. To share one profile, have the other person copy their SOMOY account ID from their dashboard. Use **Share** on the profile to grant read-only access to confirmed documents and schedules. The owner can revoke access at any time. Removing a profile revokes its shares and hides its records. The owner can restore it privately from **Removed profiles**.

### Planned deployment

Vercel runs the PHP pages and the current FastAPI endpoints on the same origin. Cloudflare Free manages DNS for a custom domain.

1. Keep `SOMOY_API_BASE` unset on Vercel so the PHP pages call same-origin `/api/` routes. Configure `MONGODB_URI` and `JWT_SECRET` (at least 32 characters) in Vercel's backend environment. Set `MONGODB_DB` if the database name differs from `somoy`.
2. Test registration, login, and dashboard access on a Vercel preview with fictional data and a test database.
3. For a custom domain, add it to the Vercel project. Copy the exact DNS records Vercel shows into Cloudflare as **DNS only**, then verify the domain and HTTPS in Vercel.

The Docker image and Cloudflare Worker configuration are optional infrastructure for a future Workers Paid deployment. Native OCR and scheduled reminders remain separate deployment work.

While FastAPI is running, open `http://localhost:8000/docs` to see the API routes available in the current build.

**First-run check:** Register through the PHP page, sign in, and create a fictional family profile. Use the demo script to check the document workflow as extraction becomes available.

## Environment Variables

Create a `backend/.env` file — **never commit real secrets to GitHub.**

```env
MONGODB_URI=mongodb://localhost:27017
MONGODB_DB=somoy
JWT_SECRET=<use-a-long-random-secret>
JWT_ALGORITHM=HS256
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
```

## Safety & Privacy

Because SOMOY handles medical information, these safeguards are built in by design:

- **No AI diagnosis** — SOMOY will not independently diagnose diseases.
- **No automatic medicine changes** — it will not change prescriptions or doses.
- **User verification** — extracted information must be reviewed before it is used.
- **Range checking** — test results are compared with the normal ranges shown on the report itself.
- **Data privacy** — authentication (JWT) and access controls protect medical records.
- **Record-based answers** — AI explanations use confirmed health information whenever possible.

## Demo Flow

1. **Family Dashboard** — Log in and open an elderly family member's profile to show their medicine schedule and progress.
2. **Upload a Report** — Upload a blood test report. SOMOY extracts the results, organises them, and explains an abnormal value in simple Bangla.
3. **Upload a Prescription** — Upload a prescription, verify the extracted medicine information, and show the daily schedule.
4. **Health Timeline & AI** — Compare past and current results, then ask the AI assistant a question based on the patient's confirmed records.

## Development Plan

| Phase | Focus |
|---|---|
| Hours 1–16 | Database, authentication, basic UI, and report processing |
| Hours 16–32 | AI integration, family profiles, medicine management, and API integration |
| Final 5 hours | Testing, bug fixing, performance improvements, and final demo preparation |

## Team

| Role | Responsibilities |
|---|---|
| Developer 1 — Backend & Database | Backend development, database design, authentication, family profiles, medicine scheduling, and APIs |
| Developer 2 — AI & Report Processing | Report text extraction, image processing, AI report analysis, prescription reading, and safety checks |
| Developer 3 — Frontend & Integration | Website interface, dashboard, report display, health charts, frontend–backend integration, and demo preparation |

## Build Order (from the SOMOY development plan)

Built in dependency order over the team's ~37-hour plan — later items cannot work without the earlier ones:

| Phase | SOMOY-specific deliverable |
|---|---|
| Hours 0–2 | API contract and extracted-JSON shapes for reports & prescriptions agreed by all three developers; MongoDB collections and indexes defined in `database/init_db.js` |
| Hours 1–16 | Caregiver registration/login (JWT), family profiles, report image upload, OpenCV + Tesseract extraction returning test rows for a sample blood report |
| Hours 16–32 | Verification screens for reports and prescriptions, range checking against the range printed on each report, Bangla explanations via Gemini 2.5 Flash, medicine schedule + APScheduler reminders from confirmed prescriptions only, health timeline with Chart.js, AI assistant grounded in confirmed records |
| Final 5 hours | Safety tests (range checker, confirmation gate, AI must refuse diagnosis/dose requests), OCR/AI failure handling, demo rehearsal with seeded fictional data from `database/seed_demo.js` |

Full breakdown by developer: `ENGINEERING_PLAN.md`. Requirements with IDs (FR-R1, FR-P3, NFR-S1…): `SRS.md`.

## Working on SOMOY (team rules)

This is a closed three-person team project, not an open-source community project:

- **Branches:** `dev1-backend` (backend, MongoDB, APIs), `dev2-ai` (OCR, Gemini, safety checks), `dev3-frontend` (UI, charts, integration). Merge to `main` only when the upload → verify → confirm flow still runs end-to-end.
- **The confirmation gate is not negotiable.** No pull request may let unconfirmed OCR/AI output create a medicine reminder, appear on the timeline, or be quoted by the AI assistant.
- **No real health data in Git. Ever.** No real reports, prescriptions, patient names, `.env` files, Gemini keys, or JWT secrets. Test and demo data must be fictional — see `tests/fixtures/` and `database/seed_demo.js`.
- **AI behaviour boundary:** code that touches `processing/` or `services/ai_service.py` must preserve the two refusals — no diagnosis, no dose changes — and be checked against `safety/ai_guardrails.py`.

## License & Use

SOMOY is a student/team project built for Bangladeshi family healthcare. It is not a medical device, is not for clinical or commercial use, and all demo data in this repository is fictional. The team has not applied an open-source licence; all rights are reserved by the project team unless a `LICENSE` file is added later.

---

**SOMOY** — Making healthcare easier to understand, manage, and remember.
