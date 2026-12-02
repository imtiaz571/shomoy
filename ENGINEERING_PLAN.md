# SOMOY — Project Structure & Development Timeline

**Role perspective:** System Engineering plan
**System:** SOMOY — AI-Powered Family Healthcare Assistant
**Stack:** PHP 8 · Bootstrap 5 / JavaScript · FastAPI (Python) · MongoDB · OpenCV + Tesseract OCR · Gemini 2.5 Flash · JWT · Chart.js · APScheduler
**Team:** 3 developers (Backend & DB / AI & Report Processing / Frontend & Integration)

> Core engineering rule for the whole project: **Nothing extracted by OCR/AI is ever used until a user confirms it.** Reminders, timeline, and AI answers run on confirmed records only. This rule shapes the folder structure, the database (`status: extracted → confirmed`), and the timeline — the verification screen is on the critical path, not an optional extra.

---

## 1. Architecture at a Glance

```text
Browser (Bootstrap 5 + JS + Chart.js)
        │  HTML rendered by PHP 8 (Vercel)
        ▼
PHP web layer (pages, navigation, templates, public API configuration)
        │  HTTPS / JSON, JWT in header
        ▼
FastAPI Backend (Vercel Functions for the current MVP)
 ├── API layer          routes only — validate, call a service, return
 ├── Service layer      business logic — reports, medicines, timeline, AI
 ├── Processing layer   OCR (OpenCV + Tesseract) → AI structuring (Gemini)
 ├── Safety layer       range check, no-diagnosis guard, confirmation gate
 └── Scheduler          APScheduler — dose reminders, refill alerts
        │
        ▼
MongoDB (PyMongo) + private object storage for deployed uploads
        │
        ▼
External: Gemini 2.5 Flash API
```

**Why layered?** Dev 2 can change the OCR/AI pipeline without touching Dev 1's APIs, and Dev 3 only ever depends on the API contract — never on internal code. Agree the API contract in Hour 0–2 and all three can work in parallel.

**Database decision — MongoDB (updated 2026-11-29, replacing MySQL from the original proposal):** FastAPI remains the backend API; MongoDB is the database. It fits SOMOY well because extracted reports and prescriptions are variable-shaped documents — report results and medicine lists are embedded as arrays inside their parent document instead of being split across joined tables. Trade-off to manage: MongoDB does not enforce the schema, so field names/types and the `extracted → confirmed` status flow must be enforced in the Pydantic models, and indexes on `user_id`, `profile_id`, and `status` must be created explicitly in `init_db.js`.

---

## 2. Project Structure

```text
somoy/
│
├── README.md
├── SRS.md
├── ENGINEERING_PLAN.md          # this file
├── .gitignore                   # .env, venv/, uploads/, __pycache__/
│
├── backend/
│   ├── requirements.txt         # fastapi, uvicorn, pymongo,
│   │                            # python-jose, passlib, opencv-python,
│   │                            # pytesseract, google-generativeai,
│   │                            # apscheduler, python-multipart, pydantic
│   ├── .env.example             # MONGODB_URI, JWT_SECRET, GEMINI_API_KEY
│   ├── run.py                   # uvicorn entry point
│   │
│   └── app/
│       ├── main.py              # app factory, router registration, CORS,
│       │                        # scheduler start-up
│       ├── core/
│       │   ├── config.py        # settings from .env (single source)
│       │   ├── database.py      # MongoDB client, get_db(), index setup
│       │   ├── security.py      # password hashing, JWT create/verify
│       │   └── dependencies.py  # get_current_user (DB via core/database.py)
│       │
│       ├── models/              # Pydantic document models — Dev 1 owns
│       │   ├── user.py          # User
│       │   ├── profile.py       # FamilyProfile
│       │   ├── report.py        # Report, ReportResult
│       │   ├── prescription.py  # Prescription, Medicine
│       │   └── medicine.py      # MedicineSchedule, DoseLog
│       │
│       ├── schemas/             # Pydantic request/response — the API contract
│       │   ├── auth.py
│       │   ├── profile.py
│       │   ├── report.py        # incl. extracted-result & confirm payloads
│       │   ├── prescription.py
│       │   ├── medicine.py
│       │   └── ai.py
│       │
│       ├── api/                 # thin routers, one file per resource
│       │   ├── auth.py          # POST /api/auth/register, /api/auth/login
│       │   ├── profiles.py      # CRUD /profiles
│       │   ├── reports.py       # POST /reports/upload, /{id}/confirm
│       │   ├── prescriptions.py # POST /prescriptions/upload, /{id}/confirm
│       │   ├── medicines.py     # GET /medicines/schedule, POST /dose/{id}/taken
│       │   ├── timeline.py      # GET /timeline/{profile_id}
│       │   └── ai.py            # POST /ai/ask
│       │
│       ├── services/            # business logic — no HTTP code in here
│       │   ├── profile_service.py
│       │   ├── report_service.py      # upload → extract → confirm flow
│       │   ├── prescription_service.py
│       │   ├── medicine_service.py    # schedule generation from CONFIRMED Rx
│       │   ├── reminder_service.py    # APScheduler jobs, refill logic
│       │   ├── timeline_service.py    # chronological view + chart series
│       │   └── ai_service.py          # prompt building from confirmed records
│       │
│       ├── processing/          # Dev 2 owns — pure input → structured output
│       │   ├── image_preprocess.py  # OpenCV: resize, denoise, threshold
│       │   ├── ocr_service.py       # Tesseract wrapper (eng + ben)
│       │   ├── report_parser.py     # raw text → test/value/unit/range rows
│       │   ├── prescription_parser.py # raw text → medicine/dose/timing rows
│       │   └── gemini_client.py     # Gemini 2.5 Flash calls, JSON parsing,
│       │                            # retry + failure handling
│       │
│       ├── safety/              # small, testable, never bypassed
│       │   ├── range_checker.py     # value vs. range PRINTED on the report
│       │   ├── confirmation_gate.py # blocks unconfirmed data from
│       │                            # reminders / timeline / AI
│       │   └── ai_guardrails.py     # no-diagnosis / no-dose-change refusal
│       │                            # patterns for AI assistant answers
│       │
│       └── utils/
│           ├── file_storage.py  # save uploads under uploads/<profile_id>/
│           └── time_utils.py    # dose times, date handling (Asia/Dhaka)
│
├── frontend/                    # Dev 3 owns — PHP pages and shared includes
│   ├── index.php               # landing + login/register
│   ├── includes/                # Shared PHP layout, navigation and API configuration
│   ├── medicines.php           # Medicine schedule and dose tracking
│   ├── dashboard.php           # family dashboard, today's medicines
│   ├── profile.php             # one family member: schedule + progress
│   ├── upload-report.php       # upload → extracted results → VERIFY screen
│   ├── upload-prescription.php # upload → extracted medicines → VERIFY screen
│   ├── report-view.php         # results, abnormal highlights, Bangla explanation
│   ├── timeline.php            # history + Chart.js comparison charts
│   ├── ai-assistant.php        # chat grounded in confirmed records
│   └── assets/
│       ├── css/app.css          # Bootstrap overrides only
│       └── js/
│           ├── api.js           # ONE fetch wrapper: base URL + JWT header
│           ├── auth.js
│           ├── dashboard.js
│           ├── verify.js        # shared verification UI — critical path
│           ├── timeline.js      # Chart.js setup
│           └── ai.js
│
├── database/
│   ├── init_db.js               # collection + index definitions for MongoDB
│   └── seed_demo.js             # demo family, sample report values (mongosh)
│                                # (fictional data only — never real patients)
│
├── uploads/                     # .gitignored — uploaded images at runtime
│
├── tests/
│   ├── test_auth.py
│   ├── test_range_checker.py    # safety: highest priority tests
│   ├── test_confirmation_gate.py
│   ├── test_report_parser.py    # with sample report text fixtures
│   └── fixtures/                # sample OCR text, sample report images
│
└── docs/
    ├── api-contract.md          # agreed endpoints + payloads (Hour 0–2)
    └── demo-script.md           # the 4-step final demo, with fallback data
```

### PHP web layer and deployment

Use PHP 8 for page entry points, reusable layouts and navigation, template rendering, and public configuration. Bootstrap styles the rendered HTML. Vanilla JavaScript handles browser interactions, API calls, and Chart.js. New web screens belong in `frontend/*.php`, with shared templates in `frontend/includes/`.

FastAPI owns authentication, authorization, MongoDB writes, the confirmation gate, OCR, AI processing, and reminder logic. PHP pages render the interface and use the API contract for persisted data and actions.

Deploy the PHP pages and the current FastAPI endpoints together on Vercel. PHP serves the interface via the existing community runtime, and the browser calls FastAPI under the same origin. Cloudflare Free manages DNS for a custom domain. Keep MongoDB credentials and JWT signing secrets in the backend environment.

Verify account creation, login, and authenticated dashboard access in a Vercel preview before configuring the custom domain. Plan native OCR hosting, private upload storage, and scheduled reminders as separate deployment milestones. Cloudflare Containers requires Workers Paid.

### Ownership map

| Area | Owner | Others depend on it for |
|---|---|---|
| `models/`, `schemas/`, `api/`, `core/`, MongoDB collections/indexes | Dev 1 — Backend & DB | API contract (Dev 3), where to save results (Dev 2) |
| `processing/`, `safety/` (with Dev 1) | Dev 2 — AI & Processing | Extracted JSON shape (Dev 1, Dev 3) |
| `frontend/` | Dev 3 — Frontend & Integration | Nothing upstream — works against mocks until APIs land |
| `services/` | Dev 1 + Dev 2 jointly | Where the confirmation gate actually lives |

### Interface contracts to agree FIRST (Hour 0–2)
1. **Extracted Report JSON** — `[{test_name, value, unit, range_low, range_high}]`
2. **Extracted Prescription JSON** — `[{medicine, dose, timing, meal_instruction, duration}]`
3. **API payloads** for upload / confirm / schedule / timeline / ask — written in `docs/api-contract.md` before coding starts.
4. **Status enum** used everywhere: `extracted` → `confirmed` (never skip).

---

## 3. Development Timeline

Your proposal sets a **~37-hour build** (16 + 16 + 5). Below is that same window, engineered: phased, with dependencies, owners, and an exit criterion per phase so you know when you're actually done — not just out of time.

### Phase 0 — Foundations & Contracts · Hours 0–2
| Task | Owner | Output |
|---|---|---|
| Repo init, `.gitignore`, folder structure above | Dev 1 | Everyone can clone & run |
| Agree API contract + extracted-JSON shapes + status enum | All 3 | `docs/api-contract.md` signed off |
| MongoDB collections & indexes v1 (`init_db.js`) | Dev 1 | Collections created, indexes on user_id / profile_id / status |
| Collect test fixtures: 2–3 sample reports, 1–2 prescriptions | Dev 2 | `tests/fixtures/` populated |
| Page wireframes (esp. the two verify screens) | Dev 3 | Build order for frontend fixed |

**Exit:** contract frozen. No contract changes after this without telling all three.

### Phase 1 — Core Skeleton · Hours 2–16 *(proposal: Hours 1–16)*
| Stream | Tasks | Exit criterion |
|---|---|---|
| Dev 1 — Backend | Auth (register/login/JWT), profile CRUD, DB models, file upload endpoint storing images | Login works; profile can be created via API |
| Dev 2 — AI/OCR | OpenCV preprocessing + Tesseract pipeline on fixture reports; report parser v1 | One sample report → structured rows (even if imperfect) |
| Dev 3 — Frontend | Login/register pages, dashboard shell, upload page wired to real upload endpoint, `api.js` with JWT | User can log in, create a profile, upload a file end-to-end |

**Milestone M1 (Hour 16):** *A user can register, log in, create a family profile, and upload a report image that returns extracted rows.* Everything after this is building on a working spine.

### Phase 2 — Features · Hours 16–32 *(proposal: Hours 16–32)*
Sequenced by dependency — this order matters:

| Order | Feature | Owner(s) | Depends on |
|---|---|---|---|
| 2.1 | Report verification screen + confirm endpoint | Dev 3 + Dev 1 | Phase 1 upload |
| 2.2 | Range checker + Bangla explanation (Gemini) + abnormal highlights | Dev 2 + Dev 3 | 2.1 |
| 2.3 | Prescription parser + verification screen | Dev 2 + Dev 3 | Verify pattern from 2.1 |
| 2.4 | Schedule generation from confirmed Rx + APScheduler reminders + mark-as-taken + adherence | Dev 1 | 2.3 |
| 2.5 | Refill alerts | Dev 1 | 2.4 |
| 2.6 | Health timeline + Chart.js comparison (e.g. glucose over months) | Dev 3 + Dev 1 | Confirmed reports (2.1) |
| 2.7 | AI assistant — confirmed-records context + guardrails | Dev 2 + Dev 1 | 2.1, `safety/ai_guardrails.py` |

**Milestone M2 (Hour 32):** *All four demo steps run end-to-end with real data, no mocks.*

> ⚠️ **Critical path:** Upload → Extract → **Verify** → Schedule. If anything slips, cut in this order: refill alerts first, then AI assistant polish — **never** cut the verification screens or range checker. They are the safety story of the project.

### Phase 3 — Hardening & Demo · Final 5 hours *(proposal: Final 5 hours)*
| Hour | Task | Owner |
|---|---|---|
| 32–33 | Integration bug sweep: full flow, fresh MongoDB database, `seed_demo.js` loaded | All 3 |
| 33–34 | Safety tests: `test_range_checker`, `test_confirmation_gate`, AI refusal check (ask it to diagnose → must refuse) | Dev 2 + Dev 1 |
| 34–35 | Error handling: bad image, OCR failure, Gemini timeout → clear message + manual entry, never silent bad data | Dev 2 + Dev 3 |
| 35–36 | Demo rehearsal #1 with demo script; prepare **fallback**: pre-confirmed demo data in case live OCR fails on stage | All 3 |
| 36–37 | Demo rehearsal #2, freeze code, no new features | All 3 |

**Milestone M3 (Hour 37):** *Demo-ready, with a seeded fallback dataset.*

### The 4-step demo this timeline is built backwards from
1. Family Dashboard → elderly member's profile, schedule & progress
2. Upload blood report → extraction + abnormal value explained in Bangla
3. Upload prescription → verify medicines → daily schedule appears
4. Timeline comparison → AI question answered from confirmed records

---

## 4. Beyond the 37 Hours — Realistic MVP Roadmap (optional)

If you continue after the demo/hackathon, this is the order a system engineer would take it to a pilot:

| Week | Focus |
|---|---|
| Week 3 | Hardening: password reset, proper file-type/size validation, upload security, logging |
| Week 4 | Reminder delivery beyond in-app: push/SMS decision, timezone & missed-dose edge cases |
| Week 5 | Bangla UX review with real caregivers, low-literacy UI pass, manual-entry flow polish |
| Week 6 | Pilot prep: privacy policy, data retention/deletion, backup, small closed pilot with consenting families |

Explicitly **not** in MVP: diagnosis, dose suggestions, doctor-side portal, payments, native mobile apps.

---

## 5. Engineering Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Handwritten prescription OCR is poor | Extraction wrong → safety risk | Verification is mandatory (FR-P3); show original image side-by-side with extracted rows on the verify screen |
| Gemini API latency / outage in demo | Demo stalls | Cached demo responses + seeded fallback data (Phase 3); retry logic in `gemini_client.py` |
| Range not printed on a report | False abnormal flags | No range → no flag. State "range not shown on report" instead of guessing |
| Contract drift between Dev 2 output & Dev 3 UI | Integration eats Phase 3 | Contract frozen in Phase 0; parsers tested against fixtures from Hour 2 |
| Scope creep (diagnosis requests, doctor portal) | Missed deadline, unsafe system | SRS §1.2 out-of-scope list is the shield — point to it |

---

## 6. Git Workflow (lightweight, 3 people)

- Branches: `main` (demo-stable), `dev1-backend`, `dev2-ai`, `dev3-frontend` — or short-lived feature branches off `main`.
- Merge to `main` only at milestones M1, M2, M3 after the flow runs.
- Never commit: `.env`, `uploads/`, real patient documents, API keys.
- Commit messages: `feat(reports): add confirm endpoint`, `fix(ocr): handle rotated images` — area prefix helps a 3-person team scan history fast.

---

*Companion documents: `README.md` (project overview & setup), `SRS.md` (requirements), `REPO_DESCRIPTION.md` (GitHub About text).*
