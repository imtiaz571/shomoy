# PHP web layer and FastAPI contract

PHP renders the pages and shared templates. The browser uses `frontend/assets/js/api.js` for requests to FastAPI. Locally, the PHP include supplies `http://127.0.0.1:8000` as the API origin. In the Vercel deployment, PHP pages and FastAPI share an origin. Cloudflare Free provides DNS for the custom domain.

| Method and path | Request | Success |
|---|---|---|
| `POST /api/auth/register` | JSON with `name`, `email`, and `password` | `201` with `access_token` and `user` |
| `POST /api/auth/login` | JSON with `email` and `password` | `200` with `access_token` and `user` |
| `GET /api/profiles` | Bearer token | `200` with the account's family profiles |
| `POST /api/profiles` | Bearer token and JSON with `name` | `201` with the profile's `id` and `name` |

### Family profile access

`GET /api/account` returns the signed-in account ID. The profile list includes `access` set to `owner` or `viewer` and optional `relationship`, `date_of_birth`, and `gender` fields. The owner can update those fields with `PUT /api/profiles/{id}`. `DELETE /api/profiles/{id}` removes the profile from active views and clears all viewer grants without discarding records. Owners can list their removed profiles with `GET /api/profiles?archived=true` and restore them privately with `POST /api/profiles/{id}/restore`.

Owners manage read-only grants at `GET` and `POST /api/profiles/{id}/viewers`. The POST body contains `account_id`. `DELETE /api/profiles/{id}/viewers/{account_id}` revokes the grant. A viewer can read the shared profile, its confirmed documents and their originals, and its medicine schedules. Mutation routes and draft extraction remain owner-only. Unavailable profiles and documents return `404`.

The browser sends `Authorization: Bearer <token>` on authenticated requests. FastAPI verifies the token and checks record ownership. Duplicate registration returns `409`, incorrect login returns `401`, and invalid request fields return `422`.

The backend owns the transition from extracted data to a confirmed record. PHP renders the review interface. Reminders, timeline entries, and assistant answers use confirmed records only.

New uploads awaiting manual entry have status `pending_review`. The extraction workflow uses `extracted` for OCR output awaiting review. To confirm a report or prescription, send `POST /api/profiles/{profile_id}/reports/{report_id}/confirm` with `recorded_on`, a nonempty `lines` array, and `verified_against_original: true`. FastAPI stores the review and changes its status to `confirmed` in one write. A profile read returns the record's status and exposes review details only when confirmed. Records confirmed before the status field was introduced retain their confirmed state.

The review screen submits browser OCR text for a JPEG, PNG, or PDF report or prescription with `POST /api/profiles/{profile_id}/reports/{report_id}/extract` and a JSON `text` field. The optional `truncated` flag marks a draft that reached the text limit. `GET` on that route returns the draft while the document is `extracted`. Both operations require the document owner's session. The API clears the draft on confirmation. Profile listings omit draft text and suggested rows.

Prescription rows use `label` for the medicine name, `value` for the dose or strength as printed, `detail` for timing, and an optional `meal_instruction`. Older confirmed rows may omit `meal_instruction`. Empty draft fields require human review. A confirmed row requires a name and dose or strength.

When a private Ollama model is configured, the selected unconfirmed JPEG or PNG prescription includes `handwriting_available: true` on the owner’s profile response. `POST /api/profiles/{profile_id}/reports/{report_id}/extract-handwriting` reads the stored photo and returns `method: "handwriting"` with suggested `lines`. Fields may be empty. An empty result preserves any existing draft. A nonempty result saves an `extracted` draft, and the owner confirms it through the usual review endpoint. A record confirmed while the model is running cannot be overwritten by the draft.

## Medicine schedule

All schedule routes require the profile owner's session. `GET /api/profiles/{profile_id}/medicine-schedule?on=YYYY-MM-DD` defaults to the current Dhaka date and returns eligible confirmed prescription rows, the selected day's dose states, and seven-day adherence counts. `GET /api/medicine-summary` returns the household dashboard's due, adherence, and refill totals per profile.

`POST /api/profiles/{profile_id}/medicine-schedule` takes a confirmed `report_id`, `line_index`, and `source_version`, plus `starts_on`, `ends_on`, explicit `HH:mm` `times`, and `verified_times: true`. Optional `doses_on_hand` and `refill_at` configure stock tracking by dose. The user can record a due dose through `POST .../{plan_id}/dose` with `on`, `at`, and `taken`, `missed`, or `skipped` as `status`. `POST .../{plan_id}/supply` updates on-hand supply. `POST .../{plan_id}/stop` ends future reminders. Reconfirming a prescription requires setting up a fresh schedule against the new version.

`GET /api/profiles/{profile_id}/reports/{report_id}/analysis` returns confirmed report rows with Bangla and English comparison text. Known test names receive a bilingual description and a source link. Missing or incompatible printed ranges leave the classification unset. Requests for an unconfirmed report return `409`.

## Record assistant

`POST /api/profiles/{profile_id}/assistant` accepts `question` (up to 320 characters) and `language` (`bn` or `en`, default `bn`). It returns a localized `message`, an `entries` array with matched values and source record IDs, and a `doctor_questions` array. Profile owners and approved viewers can ask about that profile. Archived or inaccessible profiles return `404`. Drafts are excluded, including on owner requests. Confirmed legacy records remain readable.

The app answers supported questions inside FastAPI using confirmed values and the report analyzer's Bangla and English explanations. It reports when it cannot find an answer and redirects diagnosis and medication-change questions to a doctor. It does not send records or questions to external inference.

The separate NVIDIA Build trial script uses a built-in fictional example. Run `python scripts/try-nvidia-assistant.py` with `NVIDIA_API_KEY` set in the local shell. Keep the key out of Git and browser code.

## Health timeline

`GET /api/profiles/{profile_id}/timeline` returns `documents` and `series` for an active profile visible to the signed-in account. Documents contain the ID, filename, type, and confirmed record date, newest first. A series contains a lab measurement label, unit, distinct date count, and points with the source record ID, date, numeric value, and original result text. Points are sorted oldest first. Prescriptions, numeric readings without a known unit, and qualitative results can appear in confirmed documents without contributing chart points. The chart preserves the recorded units and separates different tests and units.
