# Carewell: backend step by step

Do the steps in order. Each one ends with a check, so you know it works before you move on.

```
frontend (HTML/JS)  ──fetch + JWT──▶  backend (Express)  ──▶  MongoDB
                                            │
                                            └──X-Api-Key──▶  ml_service (FastAPI, /predict)
```

The browser only talks to Express. Express owns every rule (24-hour limit, double booking, roles),
builds the model's features from the database, calls the ML service, and saves the result.

---

## Step 0: Setup (once)

1. Install **Node 18+**, **Python 3.10+**, and either MongoDB Community Server (local) or use your Atlas cluster.
2. In VS Code install **Live Server** (frontend) and **REST Client** (to run `backend/test.http`).
3. Backend:
   ```bash
   cd backend
   npm install
   cp .env.example .env        # Windows: copy .env.example .env
   ```
   Fill `.env`: `MONGODB_URI`, a new `JWT_SECRET`, and an `ML_API_KEY` (any long random string).
4. ML service:
   ```bash
   cd ml_service
   python -m venv .venv
   .venv\Scripts\activate       # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env        # put the SAME ML_API_KEY as backend/.env
   ```

---

## Step 1: Config fixes

**What changed**
- `.env.example` replaces the real `.env` in the project. `.env` is in `.gitignore`.
- `CLIENT_ORIGIN` defaults to Live Server (`http://127.0.0.1:5500`) and accepts several origins, comma-separated.
- The email-verification link now redirects to `login.html` (it pointed to `/login`, which doesn't exist).
  If you open Live Server at the project root instead of inside `frontend/`, set
  `FRONTEND_URL=http://127.0.0.1:5500/frontend`.

**Check:** `npm run dev`, then open http://localhost:5000/health and you should see `{"ok":true}`.

---

## Step 2: Doctors and availability

**Files:** `src/seed.js`, `src/utils/time.js`, `src/controllers/doctor.controller.js`, `src/routes/doctor.routes.js`

- `npm run seed` adds 4 doctors (Mon–Fri, 9:00–12:00 and 1:00–2:30, 30-minute slots) and a verified
  staff account: `staff@carewell.clinic` / `Staff12345` (development only).
- `GET /doctors` fills both dropdowns. Visit types belong to each doctor.
- `GET /doctors/:id/availability?month=2026-12` returns every working day with its slots, each marked
  `available: true/false`. There's no "slots" collection: free slots = the doctor's schedule minus booked appointments.
- **Time zones:** the schedule says `"09:00"` in clinic time, MongoDB stores UTC. `utils/time.js` does every
  conversion with Luxon and `CLINIC_TIMEZONE`, so daylight saving is handled (9:00 AM ET = 14:00 UTC in
  winter, 13:00 UTC in summer). Each slot has a `startsAt` (UTC); the frontend sends that back when booking.

**Check:** `npm run seed`, then requests 5 and 6 in `test.http`.

---

## Step 3: Appointments and the AI connection

**Files:** `src/services/risk.js`, `src/controllers/appointment.controller.js`, `src/routes/appointment.routes.js`

Booking (`POST /appointments`) in order:
1. Validate: doctor exists, visit type belongs to the doctor, `startsAt` is a real future slot, the patient
   has fewer than 3 upcoming bookings and nothing else at that time.
2. Build the features **from the database** (never from the browser): `buildFeatures()`.
3. **Save first.** The partial unique index `{doctor, appointmentAt}` (status `scheduled`) makes MongoDB reject a
   second booking of the same slot, even if two people click at the same moment, and the API answers 409.
4. **Then score:** `scoreRisk()` calls the ML service with a 2-second timeout. If it is down or answers with
   an error, `risk` stays `null` and the dashboard shows "Not scored". A booking never fails because of the model.

Other routes: `GET /appointments/mine`, `PATCH /:id/cancel`, `PATCH /:id/reschedule` (both refused inside
24 hours for patients, re-scored after a reschedule). A patient can only touch their own appointments;
anyone else gets 404.

**Check:** requests 1–2 and 7–10 in `test.http`.

---

## Step 4: Staff dashboard API and email

**Files:** `src/controllers/staff.controller.js`, `src/routes/staff.routes.js`, `src/utils/mailer.js`

- `GET /staff/schedule?date=` returns the table rows (today by default, clinic time).
- `GET /staff/reports` returns the no-show rate by week (last 6 completed weeks), by doctor and by time of day.
  Rate = no-shows ÷ (attended + no-shows); cancelled and future visits don't count.
- `PATCH /appointments/:id/outcome` `{status: "attended" | "no_show"}` works only once the visit has started.
- `POST /appointments/:id/reminder` emails the patient and sets `reminderSent`.
- Email: without `SMTP_HOST` it prints to the terminal. For real test emails, create a free
  [Mailtrap](https://mailtrap.io) sandbox and copy its SMTP settings into `.env`.

**Optional:** `npm run seed:demo` adds 12 demo patients and 6 weeks of past visits so the charts have data.
It **deletes all appointments** first, so use it only on a development database.

**Check:** requests 11–15 in `test.http`.

---

## Step 5: The ML service

**Files:** `ml_service/train.py`, `ml_service/app.py`

1. Download `KaggleV2-May-2016.csv` from Kaggle ("Medical Appointment No Shows") into `ml_service/`.
2. Train:
   ```bash
   python train.py --data KaggleV2-May-2016.csv
   ```
   This writes `model.joblib` and `model_meta.json` (version, thresholds, scores).
3. Run:
   ```bash
   uvicorn app:app --port 8000
   ```

**The features must mean the same thing in Python and in Node**, otherwise the model gets numbers it never
saw during training. They are defined once in `train.py` and copied exactly in `services/risk.js`:

| Feature | Meaning |
|---|---|
| `leadDays` | calendar days from booking to the visit (same day = 0) |
| `weekday` | weekday of the visit, **0 = Monday** (pandas). Careful: `Doctor.schedule` uses 0 = Sunday |
| `age` | years at the visit; missing if no date of birth |
| `prevAppointments` | earlier visits whose outcome was known **when this one was booked** |
| `prevNoShows` | how many of those were missed |

Left out on purpose (good points for your report):
- **hour**: `AppointmentDay` in the Kaggle data has no time (always 00:00), so there's nothing to learn from it.
- **SMS_received**: unknown at booking time, and confounded with long lead times in this dataset.
- **Gender, neighbourhood, health flags**: the app doesn't collect them.
- **History counts only the past** (visit day < booking day). Counting all of a patient's visits would leak the future.
- **Splits are grouped by `PatientId`** (60/20/20), so no patient is in both train and test. The model is
  chosen and the thresholds are set on validation; the test set is used once, for the final numbers.

Risk labels: top 20% of validation scores = high, next 30% = medium. `model_meta.json → test_bands` shows the
real no-show rate in each band. That's the number that tells staff whether "High" is worth a phone call.

Expect modest scores (ROC-AUC around 0.6–0.7) with booking-time features only. That's honest, and it's what
a deployable model can actually know.

**Check:** requests 16–17 in `test.http`, then book again (request 7): `risk` is no longer `null`.

---

## Step 6: Frontend wiring

**Files:** `frontend/api.js` (new), `auth.js`, `index.js`, `my_appointment.js`, `dashboard.js`, small HTML edits

- `api.js` is loaded on every page before the page script. It has:
  - `api(path, {method, body})`: one function for every request, adds the token, throws the server's message.
  - `session`: "Remember me" stores the token in `localStorage`, otherwise in `sessionStorage`.
  - `requireLogin("patient" | "staff")`: sends visitors to login or to their own workspace, fills the header
    name and initials, and makes "Log Out" work.
  - `esc()`: escapes names and notes before they go into `innerHTML`.
- `my_appointment.html` and `clinic_dashboard.html` loaded `index.js` (the booking script) by mistake.
  They now load `api.js`.
- The booking page uses real doctors, visit types and availability, updates the "Your appointment" card, and
  in reschedule mode (`?reschedule=<id>`) keeps the same doctor and sends `PATCH /reschedule`.
- The dashboard's "Mark attended / No-show" only works after a visit has started; reminders only for upcoming visits.

**Check:** with the backend running, open `frontend/login.html` with Live Server, register a patient, book,
check My appointments, then log in as staff.

---

## Step 7: Test everything

```bash
# terminal 1
cd ml_service && uvicorn app:app --port 8000
# terminal 2
cd backend && npm run dev
# terminal 3
cd backend && npm run check
```

`npm run check` (`scripts/smoke-test.js`) registers a test patient, books, double-books (expects 409), tries a
time outside the schedule (expects 400), checks staff access, sends a reminder, reschedules and cancels.
It prints PASS/FAIL per step and whether the booking got a risk score.

## Run order every day

1. MongoDB (local service or Atlas)
2. `ml_service`: `uvicorn app:app --port 8000`
3. `backend`: `npm run dev`
4. `frontend`: Live Server on `login.html`
