# PHP web layer and FastAPI contract

PHP renders the pages and shared templates. The browser uses `frontend/assets/js/api.js` for requests to FastAPI. Locally, the PHP include supplies `http://127.0.0.1:8000` as the API origin. In the Vercel deployment, PHP pages and FastAPI share an origin. Cloudflare Free provides DNS for the custom domain.

| Method and path | Request | Success |
|---|---|---|
| `POST /api/auth/register` | JSON with `name`, `email`, and `password` | `201` with `access_token` and `user` |
| `POST /api/auth/login` | JSON with `email` and `password` | `200` with `access_token` and `user` |
| `GET /api/profiles` | Bearer token | `200` with the account's family profiles |
| `POST /api/profiles` | Bearer token and JSON with `name` | `201` with the profile's `id` and `name` |

The browser sends `Authorization: Bearer <token>` on authenticated requests. FastAPI verifies the token and checks record ownership. Duplicate registration returns `409`, incorrect login returns `401`, and invalid request fields return `422`.

The backend owns the transition from extracted data to a confirmed record. PHP renders the review interface. Reminders, timeline entries, and assistant answers use confirmed records only.

New uploads awaiting manual entry have status `pending_review`. The extraction workflow uses `extracted` for OCR output awaiting review. To confirm a report or prescription, send `POST /api/profiles/{profile_id}/reports/{report_id}/confirm` with `recorded_on`, a nonempty `lines` array, and `verified_against_original: true`. FastAPI stores the review and changes its status to `confirmed` in one write. A profile read returns the record's status and exposes review details only when confirmed. Records confirmed before the status field was introduced retain their confirmed state.

The review screen submits browser OCR text for a JPEG, PNG, or PDF report or prescription with `POST /api/profiles/{profile_id}/reports/{report_id}/extract` and a JSON `text` field. The optional `truncated` flag marks a draft that reached the text limit. `GET` on that route returns the draft while the document is `extracted`. Both operations require the document owner's session. The API clears the draft on confirmation. Profile listings omit draft text and suggested rows.

`GET /api/profiles/{profile_id}/reports/{report_id}/analysis` returns confirmed report rows with Bangla and English comparison text. Known test names receive a bilingual description and a source link. Missing or incompatible printed ranges leave the classification unset. Requests for an unconfirmed report return `409`.

`GET /api/profiles/{profile_id}/reports/{report_id}/prescription` returns confirmed prescription rows with parsed time-of-day slots, meal instructions, duration, and bilingual summaries. Requests for an unconfirmed prescription return `409`. `GET /api/profiles/{profile_id}/medicines` builds a profile's daily medicine schedule, Asia/Dhaka reminders, today's adherence, and refill alerts strictly from confirmed prescriptions. `POST /api/profiles/{profile_id}/medicines/dose` logs a confirmed dose as `taken`, `missed`, or `skipped`, and `POST /api/profiles/{profile_id}/medicines/supply` records user-confirmed remaining supply and refill thresholds.
