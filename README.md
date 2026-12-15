# Carewell: Clinic Appointment Booking with AI No-Show Prediction

Carewell is a web application for booking clinic appointments that uses machine learning to predict which patients are likely to miss their visit. Patients book and manage their own appointments online. Clinic staff get a dashboard that flags high-risk bookings, so they can send reminders before a slot is wasted.

## Live demo

**Website:** [https://carewell.onrender.com](https://carewell-1xk6.onrender.com)

| Role | Email | Password |
|---|---|---|
| Clinic staff | `staff@carewell.clinic` | `Staff12345` |
| Patient | register a new account on the site | |

> Hosted on Render's free plan: if the site hasn't been used for a while, the first request can take
> up to a minute while the servers wake up. Please wait and refresh.

## Features

**For patients**
- Register and log in (JWT authentication)
- Book with a doctor using real availability: fully booked days and taken slots are disabled
- View upcoming and past appointments
- Cancel or reschedule up to 24 hours before the visit

**For clinic staff**
- Schedule for any day, with a no-show risk label on each visit (Low / Medium / High)
- One-click email reminders for high-risk patients
- Mark visits as attended or no-show
- No-show rate reports by week, by doctor and by time of day
- Staff accounts require a clinic email address and email verification

## How the AI works

1. **Training (offline):** a model is trained on about 110,000 real appointments from the Kaggle [Medical Appointment No Shows](https://www.kaggle.com/datasets/joniarroba/noshowappointments) dataset.
2. **Prediction (on every booking):** the backend builds five features that are known at booking time and sends them to a Python ML service, which returns a no-show probability and a risk label.

   | Feature | Meaning |
   |---|---|
   | `leadDays` | days between booking and visit |
   | `weekday` | weekday of the visit (0 = Monday) |
   | `age` | patient's age at the visit |
   | `prevAppointments` | earlier visits with a known outcome |
   | `prevNoShows` | how many of those were missed |

3. **Action:** staff see the label on the dashboard and remind high-risk patients.
4. **Feedback:** every recorded outcome is stored with the features the model saw, which builds a dataset for retraining on the clinic's own patients.

Design choices that keep the evaluation honest:
- Only booking-time features are used. Appointment hour and `SMS_received` are left out: the dataset has no appointment times, and SMS status isn't known when a patient books.
- Patient history counts only visits that were finished before the booking date, so the model never sees the future.
- Train, validation and test splits are grouped by patient, so no patient appears in more than one split.

The prediction only supports staff decisions. Bookings still work if the ML service is down: the visit is simply shown as "Not scored."

## Tech stack

| Part | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express, MongoDB (Mongoose), JWT, Luxon, Nodemailer |
| ML service | Python, FastAPI, scikit-learn, pandas |

## Project structure

```
carewell/
├── frontend/      patient and staff pages
├── backend/       Express API (auth, doctors, appointments, staff reports)
├── ml_service/    model training (train.py) and prediction API (app.py)
├── STEPS.md       detailed setup and build walkthrough
└── DEPLOY.md      free deployment on Render (live demo)
```

## Getting started

**Requirements:** Node.js 18+, Python 3.10+, MongoDB (local or Atlas)

**1. Backend**
```bash
cd backend
npm install
cp .env.example .env      # fill in MONGODB_URI, JWT_SECRET, ML_API_KEY
npm run seed              # adds doctors and a staff account
npm run dev               # http://localhost:5000
```

**2. ML service** (download `KaggleV2-May-2016.csv` into `ml_service/` first)
```bash
cd ml_service
python -m venv .venv
source .venv/bin/activate         # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env              # same ML_API_KEY as the backend
python train.py --data KaggleV2-May-2016.csv
uvicorn app:app --port 8000
```

**3. Frontend:** open `frontend/login.html` with VS Code Live Server.

**4. Test everything:** with the backend and ML service running:
```bash
cd backend
npm run check
```

**Demo staff login** (created by `npm run seed`, development only): `staff@carewell.clinic` / `Staff12345`

See [STEPS.md](STEPS.md) for the full walkthrough, and [DEPLOY.md](DEPLOY.md) to put it online.

## Model results

After training, `ml_service/model_meta.json` records:
- ROC-AUC and PR-AUC on the held-out test set
- the actual no-show rate within each risk band (Low / Medium / High)

## License

Developed as an undergraduate academic project.
