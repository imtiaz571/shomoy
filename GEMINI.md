# SOMOY (`সময়`) — Project System Instructions

## 1. Project Overview
- **Product:** SOMOY — AI-Powered Family Healthcare Assistant for Bangladesh.
- **Stack:**
  - **Web layer:** PHP 8 + Bootstrap 5 + Vanilla JS + Chart.js (`frontend/`)
  - **Backend:** FastAPI + PyMongo (MongoDB) + OpenCV + Tesseract OCR + Gemini 2.5 Flash + APScheduler (`backend/`)
  - **Database:** MongoDB (`database/init_db.js`, `database/seed_demo.js`)
  - **Tests & Docs:** `tests/`, `docs/`
- **Core Safety Rule (Non-Negotiable):**
  - Nothing extracted by OCR/AI is ever used until a user explicitly confirms it (`status: "extracted"` -> `"confirmed"`).
  - Reminders, health timeline charts, and AI assistant answers run on **confirmed records only**.
  - SOMOY never diagnoses diseases and never recommends or changes medicine doses.

Use PHP for page rendering, shared includes, navigation, and public API configuration. Keep database access, auth, verification rules, OCR, and AI processing in FastAPI. The MVP runs PHP and FastAPI on Vercel and uses Cloudflare Free for custom-domain DNS.

## 2. Current Project State
- **File structure:** Scaffolded from `ENGINEERING_PLAN.md` with `.php` frontend pages (`index.php`, `dashboard.php`, `profile.php`, `upload-report.php`, `upload-prescription.php`, `report-view.php`, `timeline.php`, `ai-assistant.php`).
- **Implemented so far:**
  - `frontend/index.php` (clean minimal Sign In / Create Account screen)
  - `frontend/assets/css/app.css` (DESIGN_SYSTEM v2.0 tokens + Cinema Dark)
  - `frontend/assets/js/api.js` (centralized `SOMOY_API` fetch + JWT wrapper)
  - `frontend/assets/js/auth.js` (auth tabs, EN/বাংলা toggle, Light/Dark theme toggle)
- **Implementation status:** Check the current source and API routes before treating a planned feature as available.
- **Local PHP Preview:** XAMPP PHP is at `C:\xampp\php\php.exe` (not on `PATH`). Run:
  `C:\xampp\php\php.exe -S 127.0.0.1:8080 -t frontend`

## 3. Design System & Skills Used
All UI work must follow `DESIGN_SYSTEM.md` (v2.0) and the `frontend-design` skill (`C:\Users\imtia\.gemini\config\skills\frontend-design\SKILL.md`):
- **Colour Tokens:**
  - Light: `--bg: #FFFFFF`, `--bg-subtle: #F6F6F4`, `--surface: #F0F0EF`, `--ink: #111111`, `--text-2: #6F6F6C`, `--border: #E5E5E2`
  - Accents: `--palm: #0F6B5D` (brand/confirmed), `--marigold: #D9822B` (**verify/unconfirmed ONLY** — never decorative), `--alert: #DC2626` (out-of-range/errors), `--accent-blue: #2563EB`
  - **Cinema Dark** (`[data-theme="dark"]`): `#000000` ground, `#FFFFFF` ink, `#242424` hairlines, toggled in-app.
- **Typography:**
  - `DM Sans` (400/500/700) for UI, `Newsreader` italic (max 1 italic serif word per headline), `Hind Siliguri` for Bangla (`সময়`, `বাংলা`), `tabular-nums` for readings/doses.
- **Radius & Elevation:**
  - Pill (`999px`) for buttons, inputs, tabs, chips; `16px` (`--radius-card`) for cards only; `0` for data panels.
  - Hairline `1px` borders, zero hard shadows (`--shadow-soft` for hero panel/toasts only).
- **UI Principles:**
  - Restraint + repetition, one loud element per screen, ink-pill primary CTA, no fake/hardcoded patient data or clutter on public screens, `>= 44px` touch targets, `prefers-reduced-motion` respected.

## 4. Installed Engineering Skills
- `frontend-design` — visual direction, typography, restraint, and avoiding templated defaults.
- `gravitas` (`gravitas`, `gravitas-highstakes`, `gravitas-python`, `gravitas-typescript`) — installed globally in `C:\Users\imtia\.gemini\config\skills\` for grounded edits, scoped changes, and evidence-backed verification.

## 5. Git & Branching Rules
- **Branches:** `main`, `frontend`, `backend`, `database`, `ai-processing`, `testing`.
- **Commit & Push Workflow:** Never push all files at once. Stage, commit, and push **each file one by one** (one file per commit and push) unless explicitly instructed otherwise.
- **Never commit:** `.env`, `uploads/`, or real patient documents.
