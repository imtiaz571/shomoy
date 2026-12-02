# Software Requirements Specification (SRS)

## SOMOY — AI-Powered Family Healthcare Assistant

| | |
|---|---|
| **Version** | 1.0 |
| **Status** | Draft — based on the SOMOY Idea Proposal |
| **Tagline** | Making healthcare easier to understand, manage, and remember. |

---

## 1. Introduction

### 1.1 Purpose
This document specifies the functional and non-functional requirements for SOMOY, an AI-powered family healthcare assistant. It is intended for the development team, evaluators, and any future contributors, and serves as the reference against which the system is built and tested.

### 1.2 Scope
SOMOY is a web platform that:
- Reads uploaded medical reports and prescriptions (photo / scan).
- Explains report results in simple Bangla (and English).
- Organises confirmed health information into family-member profiles.
- Builds medicine schedules with reminders, adherence tracking, and refill alerts from **verified** prescriptions.
- Shows a health timeline comparing results over time.
- Provides an AI assistant that answers questions using **confirmed records only**.

SOMOY is **out of scope** for: diagnosing diseases, prescribing or changing medicines/doses, emergency care, and replacing consultation with a doctor.

### 1.3 Definitions

| Term | Meaning |
|---|---|
| User | A registered account holder (typically a family caregiver). |
| Family Profile | A health profile for one family member, managed under a user account. |
| Report | A medical test report uploaded as an image or scan. |
| Prescription | A doctor's prescription uploaded as an image or scan (printed or handwritten). |
| Extracted Data | Information read from a document by OCR/AI before user confirmation. |
| Confirmed Record | Extracted data reviewed, corrected if needed, and saved by the user. Only confirmed records may drive reminders, timeline, and AI answers. |
| Normal Range | The reference range printed on the report itself, used for flagging results. |

### 1.4 References
- SOMOY Idea Proposal (Simplified Proposal, source document for this SRS).

### 1.5 Overview
Section 2 describes the product, users, and constraints. Section 3 lists specific functional requirements. Section 4 covers non-functional requirements. Sections 5–7 cover data, safety, and acceptance criteria.

---

## 2. Overall Description

### 2.1 Product Perspective
SOMOY is a standalone web system with a modular architecture: a PHP 8 web layer, a FastAPI backend, a MongoDB database, an OCR pipeline (OpenCV + Tesseract), an AI service (Gemini 2.5 Flash), and a scheduler (APScheduler) for medicine reminders.

### 2.2 Product Functions (summary)
1. User registration, login, and JWT-based authentication.
2. Family profile management with access permissions.
3. Medical report upload, extraction, Bangla explanation, and abnormal-value highlighting.
4. Prescription upload, extraction, and mandatory user verification.
5. Medicine scheduling, reminders, adherence tracking, and refill alerts.
6. Health timeline with comparison and charts.
7. AI assistant grounded in confirmed records.

### 2.3 User Classes
- **Family caregivers** — primary users; manage healthcare for parents, children, or relatives.
- **Patients with long-term conditions** — e.g. diabetes, high blood pressure; need regular monitoring.
- **Rural and semi-urban family users** — need clear, simple Bangla explanations; may have lower digital literacy, so UI language must be simple.

### 2.4 Operating Environment
- PHP 8 renders pages and shared templates. Bootstrap 5, vanilla JavaScript, and Chart.js provide browser styling and interaction. The MVP uses Vercel for PHP and FastAPI and Cloudflare Free for custom-domain DNS.
- Backend: FastAPI (Python) with MongoDB (accessed via PyMongo).
- External services: Gemini 2.5 Flash API; Tesseract OCR running server-side.

### 2.5 Design and Implementation Constraints
- AI model is Gemini 2.5 Flash; OCR is Tesseract with OpenCV preprocessing.
- Authentication must use JWT.
- Medicine reminders must use APScheduler (or an equivalent backend scheduler if replaced by team decision, recorded in a revision of this SRS).

### 2.6 Assumptions and Dependencies
- Users upload legible photos/scans; extraction quality depends on image quality, especially for handwriting.
- Internet access is available for AI processing.
- The normal range printed on a report is available for range checking; if absent, no abnormal flag is asserted.
- Handwritten prescription extraction is best-effort and therefore always requires user verification (see FR-P2).

---

## 3. Functional Requirements

### 3.1 Authentication & Accounts
- **FR-A1** The system shall allow a user to register and log in.
- **FR-A2** The system shall issue a JWT on successful login and require it for access to health records.
- **FR-A3** The system shall deny unauthenticated access to reports, prescriptions, medicines, and profiles.

### 3.2 Family Healthcare Management
- **FR-F1** A user shall be able to create, view, edit, and delete family member profiles under their account.
- **FR-F2** Each report, prescription, medicine schedule, and timeline shall belong to exactly one family profile.
- **FR-F3** The system shall enforce access permissions so a user can only view information they are allowed to see.

### 3.3 Medical Report Analyzer
- **FR-R1** The system shall allow upload of a report as a photo or scan (image file).
- **FR-R2** The system shall extract test names, values, and units using OCR/image processing and AI structuring.
- **FR-R3** The system shall compare each extracted value with the normal range stated on the report and highlight values outside that range.
- **FR-R4** The system shall explain extracted results and medical terms in simple Bangla; English explanation shall also be available.
- **FR-R5** The user shall be able to review, correct, and confirm extracted results before they are saved as a confirmed record.
- **FR-R6** Unconfirmed extracted data shall not appear in the health timeline or be used by the AI assistant.

### 3.4 Prescription Reader
- **FR-P1** The system shall allow upload of a printed or handwritten prescription as a photo or scan.
- **FR-P2** The system shall attempt to extract medicine name, dose, timing, and meal instruction (before/after food) for each medicine. **This extraction is advisory only.**
- **FR-P3** The user **must** review and confirm (or correct) all extracted prescription data before it is saved. No medicine schedule may be created from unconfirmed data.
- **FR-P4** The system shall not alter a medicine name, dose, or instruction on its own after confirmation; changes require explicit user edit.

### 3.5 Smart Medicine Reminder
- **FR-M1** From a confirmed prescription, the system shall generate a daily medicine schedule for the relevant family profile.
- **FR-M2** The system shall send / display reminders at scheduled dose times (APScheduler).
- **FR-M3** The user shall be able to mark each dose as taken (or missed/skipped).
- **FR-M4** The system shall track adherence from taken/missed records and show it on the dashboard.
- **FR-M5** The system shall generate a refill alert when a medicine's remaining supply, as entered/confirmed by the user, is running low.

### 3.6 Health Timeline
- **FR-T1** The system shall list a profile's confirmed reports and prescriptions in chronological order.
- **FR-T2** The user shall be able to compare the same measurement (e.g. blood glucose) across different dates.
- **FR-T3** The system shall visualise changes over time using charts (Chart.js).

### 3.7 AI Healthcare Assistant
- **FR-AI1** The user shall be able to ask questions in Bangla or English about a profile's confirmed records.
- **FR-AI2** Answers shall be based on confirmed records whenever possible, and shall state when the records do not contain the answer.
- **FR-AI3** The assistant shall help the user prepare questions to ask their doctor.
- **FR-AI4** The assistant **shall not** diagnose a disease, and **shall not** recommend starting, stopping, or changing a medicine or dose. Requests of that kind shall receive a safe response directing the user to a doctor.

### 3.8 Workflow (applies to all document features)
Upload → Extract → AI organises/explains → **User verifies/corrects** → Save as confirmed record → Use for reminders, tracking, and AI assistance.

---

## 4. Non-Functional Requirements

### 4.1 Safety (mandatory)
- **NFR-S1** No AI diagnosis anywhere in the system.
- **NFR-S2** No automatic medicine or dose changes.
- **NFR-S3** No reminder, timeline entry, or AI answer may be generated from unconfirmed extracted data.
- **NFR-S4** Abnormal flags must be based on the range printed on the report, not on an AI-invented range.

### 4.2 Security & Privacy
- **NFR-SEC1** All health records require authenticated (JWT) access.
- **NFR-SEC2** Passwords must be stored hashed, never in plain text.
- **NFR-SEC3** API keys and secrets must be kept in environment variables, never committed to the repository.
- **NFR-SEC4** Access controls must isolate one account's family profiles from other accounts.

### 4.3 Usability
- **NFR-U1** Report explanations must be in simple Bangla understandable to a non-medical user.
- **NFR-U2** The verification step (FR-R5, FR-P3) must be clear and unavoidable — extracted data must be visibly presented for review before saving.

### 4.4 Performance & Reliability
- **NFR-P1** Ordinary pages (dashboard, timeline, schedule) should load without noticeable delay under demo conditions.
- **NFR-P2** If OCR or AI extraction fails, the system shall show a clear error and allow re-upload or manual entry, rather than saving partial/incorrect data silently.

### 4.5 Maintainability
- **NFR-M1** The system shall be modular (frontend / backend API / OCR / AI / scheduler) so components can be changed independently.

---

## 5. Data Requirements

Core collections (logical model — MongoDB is schema-flexible, so the fields below are enforced at the application level with Pydantic models, not by the database):

| Collection | Key fields |
|---|---|
| User | _id, name, email, password hash, created_at |
| FamilyProfile | _id, user_id (owner reference), name, relationship, date_of_birth, gender |
| Report | _id, profile_id, uploaded_file, report_date, status (extracted / confirmed), created_at |
| ReportResult | Can be embedded in the Report document as an array: test_name, value, unit, normal_range_low, normal_range_high, is_abnormal, explanation_bn, explanation_en |
| Prescription | _id, profile_id, uploaded_file, prescription_date, status (extracted / confirmed) |
| Medicine | Can be embedded in the Prescription document as an array: name, dose, timing, meal_instruction, duration, remaining_quantity |
| MedicineSchedule | _id, profile_id, medicine_name, scheduled_time, date |
| DoseLog | _id, schedule_id, status (taken / missed / skipped), marked_at |
| Timeline | Derived view over confirmed Reports and Prescriptions by date |

---

## 6. External Interface Requirements

- **User interface:** Responsive PHP-rendered web UI (Bootstrap 5) with dashboard, profile view, upload screens, verification screens, report view, timeline with Chart.js charts, and AI assistant view.
- **APIs:** REST API provided by FastAPI; interactive documentation at `/docs`. Indicative endpoints (final paths are a design decision):
  - `POST /api/auth/register`, `POST /api/auth/login`
  - `GET/POST /profiles`, `GET/PUT/DELETE /profiles/{id}`
  - `POST /reports/upload`, `GET /reports/{id}`, `POST /reports/{id}/confirm`
  - `POST /prescriptions/upload`, `POST /prescriptions/{id}/confirm`
  - `GET /medicines/schedule`, `POST /medicines/dose/{id}/taken`
  - `GET /timeline/{profile_id}`
  - `POST /ai/ask`
- **External services:** Gemini 2.5 Flash API (AI structuring, explanation, assistant); Tesseract OCR (local/server-side).

---

## 7. Acceptance Criteria (Demo)

The system is acceptable for the final demonstration when all four steps succeed:

1. **Family Dashboard** — Login and opening an elderly family member's profile shows their medicine schedule and progress.
2. **Report** — Uploading a blood test report extracts and organises results and explains an abnormal value in simple Bangla.
3. **Prescription** — Uploading a prescription, verifying the extracted medicines, produces a correct daily schedule.
4. **Timeline & AI** — Past and current results can be compared, and the AI assistant answers a question based only on the patient's confirmed records, without diagnosing or changing any dose.

---

## 8. Development Plan (from proposal)

| Role | Responsibilities |
|---|---|
| Developer 1 — Backend & Database | Backend, database design, authentication, family profiles, medicine scheduling, APIs |
| Developer 2 — AI & Report Processing | Text extraction, image processing, AI report analysis, prescription reading, safety checks |
| Developer 3 — Frontend & Integration | UI, dashboard, report display, health charts, frontend–backend integration, demo preparation |

| Timeline | Focus |
|---|---|
| Hours 1–16 | Database, authentication, basic UI, report processing |
| Hours 16–32 | AI integration, family profiles, medicine management, API integration |
| Final 5 hours | Testing, bug fixing, performance improvements, final demo preparation |

---

*End of SRS v1.0 — update this document, with a version bump, whenever a requirement changes.*
