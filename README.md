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

SOMOY limits Google OCR attempts to 25 per UTC day in production and 5 per UTC day per test database. Use one production database and one test database with this Google project to keep SOMOY below Google's first 1,000 free document OCR units per month. Other usage under the billing account can still produce charges. [Cloud Vision pricing](https://cloud.google.com/vision/pricing)

For a local handwriting model, run Ollama on the API host bound to loopback with `OLLAMA_NO_CLOUD=1`, pull `qwen3.5:4b` or `qwen3.5:9b`, and set that tag as `SOMOY_PRESCRIPTION_HANDWRITING_MODEL` in `backend/.env`. Local models are disabled on Vercel.

Uploading a prescription starts extraction and fills the unverified review form. Gemini supports photographs and PDFs, with browser OCR available for printed text and as a fallback. For photos, **Select the medicine area** lets you retry a specific area. Confirm the document before verifying and activating any proposed medicine schedules.

### C. Smart Medicine Reminder
Builds a daily medicine schedule from a verified prescription. View medicines, mark doses as taken, track adherence, and get refill alerts. Optional browser notifications alert you when scheduled doses are due while the selected family member’s Medicines page remains open; permission is requested only after you choose to enable them.

### D. Family Healthcare Management
Create profiles for family members and manage their healthcare information in a shared account, with access permissions so each person only sees what they are allowed to see.

### E. AI Healthcare Assistant
Answers questions about uploaded and **confirmed** records, explains medical information in Bangla or English, and helps users prepare questions for their doctor. It does not diagnose or recommend changing doses.

### F. Health Timeline
Organises reports and prescriptions by date. Compare results from different dates and view changes in measurements — such as blood glucose over several months — with charts.

Open **Health timeline** and select a family member. Choose a measurement to see its readings and source reports over time. Use the document filter to show only reports or prescriptions. The timeline uses confirmed records and plots readings in their recorded units.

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
| Backend | PHP 8.4+ (no framework, no Composer packages) |
| Database | MongoDB (via the PHP `mongodb` extension) |
| Web layer | PHP 8, Bootstrap 5, vanilla JavaScript, Chart.js |
| Report Processing | OpenCV, Tesseract OCR |
| AI Processing | Gemini 2.5 Flash |
| Authentication | Firebase sign-in and revocable sessions |
| Charts & Health Tracking | Chart.js |
| Medicine Reminders | APScheduler |

## System Architecture

SOMOY is split into four layers because of one specific risk: OCR and AI can misread a handwritten prescription or a report value. So extraction (`backend/src/parsers.php`, `handwriting.php`) is kept separate from use (the other services in `backend/src/`), and `backend/src/safety.php` sits between them — no extracted value reaches a reminder, a chart, or an AI answer without passing the confirmation gate and, for reports, the range checker:

```text
┌─────────────┐      ┌──────────────────┐      ┌─────────────────┐
│ PHP Web App │─────▶│  PHP API Backend │─────▶│    MongoDB      │
│ HTML /      │ Auth │  Auth · Profiles │      │  Users · Family │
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
shomoy-ai/
├── api/
│   ├── index.php                 # The API entry point (served by the Docker image)
│   └── site.php                  # Serves the app shell and old page URLs
│
├── backend/                      # The API, in plain PHP
│   ├── app.php                   # Loads backend/.env, registers routes, serves a request
│   ├── routes/                   # HTTP endpoints, one file per area
│   │   ├── auth.php              # Sign-in, preferences, account, Google Calendar
│   │   ├── profiles.php  medicines.php  documents.php
│   │   └── assistant.php         # Assistant chats and closed-tab reminders
│   ├── src/
│   │   ├── core.php              # Environment, text helpers, time (Asia/Dhaka)
│   │   ├── http.php              # Requests, responses, router, background tasks
│   │   ├── db.php                # MongoDB access, indexes, query timing
│   │   ├── validate.php          # Request schemas and FastAPI-style 422 errors
│   │   ├── security.php          # Session tokens, profile access (owner / viewer)
│   │   ├── safety.php            # Confirmation gate, range checker, AI guardrails
│   │   ├── parsers.php           # OCR text → suggested rows
│   │   ├── handwriting.php       # Gemini, Cloud Vision and local readers
│   │   ├── documents.php         # Encrypted originals and photo previews (GD)
│   │   ├── prescriptions.php  schedule.php  reports.php  assistant.php
│   │   └── integrations.php      # Firebase, Google Calendar, Web Push
│   ├── scripts/create_indexes.php # One-off: build MongoDB indexes in production
│   └── .env.example
│
├── Dockerfile  docker/           # The API image: PHP + Apache + MongoDB extension
├── render.yaml                   # Render Blueprint for the API (Singapore)
│
├── frontend/
│   ├── index.html                # App shell (static in production)
│   ├── index.php                 # Local dev: fills in the local API address
│   └── assets/
│       ├── css/app.css
│       ├── ocr/                  # Generated by `npm run prepare:ocr` (OCR engine + language data)
│       └── js/
│           ├── app.js            # Entry point: boot, routing, screen loading
│           ├── router.js         # Hash-based routes
│           ├── reminders-worker.js  # Service worker (path must not change)
│           ├── api/              # Talks to the backend: client, documents, medicines
│           ├── components/       # Shared UI (shell, modals, icons) and charts
│           ├── i18n/             # Bangla and English text
│           ├── lib/              # Helpers and in-browser OCR
│           └── screens/          # One file per screen
│
├── scripts/prepare-ocr.cjs       # Copies OCR files into place (used by the Vercel build)
├── package.json                  # Frontend build dependencies (OCR)
├── vercel.json                   # Build, routes and headers for Vercel
└── firebase.json                 # Firebase Authentication providers
```

**How the layers fit together:** `backend/routes/` validate requests and delegate → the services in `backend/src/` hold the business logic → `parsers.php` and `handwriting.php` turn documents into structured data → `safety.php` gates everything before it can be used. Extracted data carries `status: extracted` until a user confirms it (`status: confirmed`); only confirmed records feed reminders, the timeline, and the AI assistant.

## Getting Started

### Prerequisites

- PHP 8.4+ with the `mongodb`, `curl`, `mbstring`, `intl`, `gd` and `openssl` extensions (on Windows, enable them in `php.ini`; the MongoDB extension DLL comes from the [driver releases](https://github.com/mongodb/mongo-php-driver/releases))
- MongoDB (local install or a free MongoDB Atlas cluster)
- Tesseract OCR (installed on your system, with Bangla + English language data if you plan to OCR Bangla text)
- A Gemini API key

### Installation

```bash
# 1. Clone this repository and enter it
git clone <url-of-this-repository>
cd somoy

# 2. Configure environment
cp backend/.env.example backend/.env
# Edit backend/.env: set MONGODB_URI, a long random JWT_SECRET, and your SOMOY_GEMINI_API_KEY

# 3. Make sure MongoDB is running locally (or your Atlas URI is set in backend/.env)
# No schema creation needed: collections are created on first use, and indexes
# are built on the first request.

# 4. Run the API on port 8000 (the local frontend calls it there)
php -S 127.0.0.1:8000 api/index.php
```

From the repository root, serve the PHP frontend with `php -S 127.0.0.1:8080 -t frontend api/site.php` and open `http://127.0.0.1:8080` to sign in to Shomoy. On Windows with XAMPP, use `C:\xampp\php\php.exe` if PHP is missing from PATH.

For local OCR, run `npm ci` and `npm run prepare:ocr` from the repository root. Vercel's build copies the same OCR engine and language files into its public output. The review screen reads JPEG and PNG files and scanned PDFs of up to eight pages. Recognition runs in the browser and saves its text as an unverified draft. Check suggested rows against the original or enter them manually. After confirmation, the report view shows simple Bangla and English descriptions for common tests and compares numbers only against the report's own printed limits. Prescription review suggests medicine names, doses or strengths, timing, and meal instructions when recognized, with the OCR text available alongside the original.

Under **Medicines**, select a medicine from a confirmed prescription and enter its schedule dates and exact times in Dhaka time. The dashboard and Medicines page refresh in-app reminders while open. Mark each due dose as taken, missed, or skipped to update the seven-day record. If you enter the number of doses on hand and a refill threshold, a refill alert appears when the recorded balance reaches that threshold.

The free-tier demo delivers reminders in the open dashboard or Medicines page. Background delivery when the site is closed requires separate scheduling and notification infrastructure.

On the household dashboard, add or edit family profiles and optionally record their relationship, date of birth, and gender. To share one profile, have the other person copy their SOMOY account ID from their dashboard. Use **Share** on the profile to grant read-only access to confirmed documents and schedules. The owner can revoke access at any time. Removing a profile revokes its shares and hides its records. The owner can restore it privately from **Removed profiles**.

Account preferences support personal care, family care, or both. A personal profile is created on first use for personal and combined accounts. The Medicines page stores each patient's meal times separately. Changes take effect the next day for schedules set to follow meals. Unclear timing and durations remain open for the user to verify.

### Firebase sign-in

Enable both **Email/Password** and **Google** in Firebase Authentication for the project used by SOMOY. Set `SOMOY_FIREBASE_API_KEY` in the API environment. Set `SOMOY_FIREBASE_PROJECT_ID` and `SOMOY_FIREBASE_AUTH_DOMAIN` if deploying with a different Firebase project or auth domain. Add each deployed site hostname to Firebase Authentication’s authorized domains. [Email/password setup](https://firebase.google.com/docs/auth/web/password-auth) · [Google sign-in setup](https://firebase.google.com/docs/auth/web/google-signin)

The app only offers sign-in. Provision and verify email/password accounts in Firebase before use. A first Google sign-in can create a Firebase account. A previously registered SOMOY user must use the same verified email and may need to enter their previous SOMOY password once to link existing records.

### Document storage and closed-tab reminders

Set `SOMOY_DOCUMENT_KEY` to a base64url-encoded 32-byte secret to encrypt new uploaded originals with AES-256-GCM. Back up the key securely. Older originals stay readable, and the configured key is required to open its encrypted uploads. Use a database with encryption at rest and TLS for all medical metadata and backups.

For closed-tab reminders, configure `SOMOY_PUSH_PUBLIC_KEY` and `SOMOY_PUSH_PRIVATE_KEY` with a VAPID key pair, set `SOMOY_PUSH_SUBJECT` to a support `mailto:` address, and set a long random `SOMOY_REMINDER_SECRET`. Store the private key and dispatcher secret as backend secrets. Closed-tab reminders also need a scheduler that calls the production `/api/reminders/dispatch` HTTPS endpoint every minute with `Authorization: Bearer <SOMOY_REMINDER_SECRET>`. This repository no longer includes one. Use **Meal times and reminders** in each owned profile, then enable closed-tab reminders on the device. Browser or operating-system settings determine which quick actions are available.

### Vercel deployment

Vercel serves the app shell as a static `index.html` and forwards `/api/*` to the PHP API, which runs as a Docker service on Render in Singapore, next to the MongoDB Atlas cluster. (Vercel's PHP runtime has no MongoDB extension.) Keep the two in the same region: every database query crosses the distance between them. The browser uses same-origin `/api/*` routes, including the Google Calendar callback. Leave `SOMOY_API_BASE` unset on Vercel. Cloudflare Free manages DNS for `shomoy.tech`.

The API builds MongoDB indexes on its first request after each start. To build them by hand after changing `ensure_indexes` in `backend/src/db.php`, run `php backend/scripts/create_indexes.php`. Each API response carries a `Server-Timing` header with its database time and query count, visible in the browser's network panel.

1. Configure MongoDB, the JWT signing secret, and Firebase in Vercel’s production environment. Retain any existing document or calendar encryption keys when updating the deployment.
2. Stage the release with `vercel deploy --prod --skip-domain`. Check the homepage, the public Firebase config endpoint, and an authenticated request from a test account before promoting it. [Vercel deployment staging](https://vercel.com/docs/cli/deploy)
3. If the custom domain changes, add it to the Vercel project and copy the DNS records Vercel provides to Cloudflare.

Every API route is registered in `backend/routes/`; `backend/app.php` lists the files.

**First-run check:** Sign in with a verified Firebase test account and create a fictional family profile in the test database.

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
- **Data privacy** — revocable sessions and profile access controls protect medical records. Deploy frontend and API together and run `php backend/scripts/create_indexes.php` for the session expiry index. This update requires signing in again and re-enabling browser reminders. Sessions expire after seven days. Same-origin HTTPS uses a Secure HttpOnly cookie plus a browser marker. Split-origin and local HTTP clients use tab-scoped bearer credentials. Use same-origin HTTPS in production.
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
- **No real health data in Git. Ever.** No real reports, prescriptions, patient names, `.env` files, Gemini keys, or JWT secrets. Test and demo data must be fictional.
- **AI behaviour boundary:** code that touches `backend/src/handwriting.php`, `parsers.php` or `assistant.php` must preserve the two refusals — no diagnosis, no dose changes — and be checked against the guardrails in `backend/src/safety.php`.

## License & Use

SOMOY is a student/team project built for Bangladeshi family healthcare. It is not a medical device, is not for clinical or commercial use, and all demo data in this repository is fictional. The team has not applied an open-source licence; all rights are reserved by the project team unless a `LICENSE` file is added later.

---

**SOMOY** — Making healthcare easier to understand, manage, and remember.
### Google Calendar reminders

Set `SOMOY_CALENDAR_CLIENT_ID`, `SOMOY_CALENDAR_CLIENT_SECRET`, `SOMOY_CALENDAR_REDIRECT_URI`, and `SOMOY_CALENDAR_TOKEN_KEY` on the backend to enable the optional connection on Medicines. Create a Google Cloud OAuth web application, enable the Calendar API, and register the exact production callback URL `https://shomoy.tech/api/auth/google-calendar/callback`. During OAuth testing, add the Google accounts that will test the connection to the consent screen. The token key is a URL-safe base64-encoded 32-byte secret. Generate one locally with `php -r "echo strtr(base64_encode(random_bytes(32)), '+/', '-_');"` and store it in the backend secret manager.

Each connection creates a dedicated SOMOY Medicines calendar for the selected profile. SOMOY requests access to calendars created by the app and encrypts the refresh token before storing it. Schedule changes trigger reconciliation. The existing reminder dispatcher retries pending updates when its shared secret and a scheduled caller are configured. Disconnecting removes that profile's dedicated calendar.
