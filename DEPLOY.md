# Deploying Carewell (free) for a live demo

Everything runs on **Render** (free plan) plus your existing **MongoDB Atlas** database:

| Part | Render service type | Folder |
|---|---|---|
| Website pages | Static Site (always on) | `frontend/` |
| API | Web Service, Node | `backend/` |
| AI model | Web Service, Python | `ml_service/` |

> **Free plan limitation:** free web services go to sleep after 15 minutes without visitors, and the first
> request after that takes about a minute to wake them up. Before showing the demo, open both `/health`
> links (step 6) and wait until they answer.

---

## 1. Put the project on GitHub

1. Train the model locally first (`python train.py ...`), so `ml_service/model.joblib` and
   `ml_service/model_meta.json` exist. The server can't train it: the Kaggle CSV is not uploaded.
2. Check `.gitignore` keeps out `.env`, `node_modules/`, `.venv/` and `*.csv` (it does by default).
3. Push the whole `carewell` folder to a GitHub repository.

## 2. MongoDB Atlas: allow Render to connect

Render's free plan has no fixed IP address, so in Atlas go to **Security → Network Access → Add IP Address**
and add `0.0.0.0/0` (allow from anywhere). Your strong database password is what protects it.

## 3. Deploy the ML service

In Render: **New → Web Service**, then pick your repository.

| Setting | Value |
|---|---|
| Name | `carewell-ml` |
| Root Directory | `ml_service` |
| Runtime | Python |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app:app --host 0.0.0.0 --port $PORT` |
| Instance type | Free |

Environment variable: `ML_API_KEY` = your ML key.

When it's live, opening `https://carewell-ml.onrender.com/health` shows the model version.

## 4. Deploy the backend

**New → Web Service**, same repository:

| Setting | Value |
|---|---|
| Name | `carewell-api` |
| Root Directory | `backend` |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Instance type | Free |

Environment variables (same as your local `.env`, with the live addresses):

```
MONGODB_URI=mongodb+srv://...            (your Atlas string)
JWT_SECRET=...                           (your secret)
STAFF_EMAIL_DOMAIN=carewell.clinic
CLINIC_TIMEZONE=America/New_York
ML_SERVICE_URL=https://carewell-ml.onrender.com
ML_API_KEY=...                           (same as the ML service)
ML_TIMEOUT_MS=10000
API_PUBLIC_URL=https://carewell-api.onrender.com
CLIENT_ORIGIN=https://carewell.onrender.com
FRONTEND_URL=https://carewell.onrender.com
```

Don't set `PORT`: Render sets it.

## 5. Deploy the frontend

1. Open `frontend/api.js` and set `LIVE_API` to your backend address, e.g.
   `const LIVE_API = "https://carewell-api.onrender.com";`, then commit and push.
2. In Render: **New → Static Site**, same repository:

| Setting | Value |
|---|---|
| Name | `carewell` |
| Root Directory | `frontend` |
| Build Command | *(leave empty)* |
| Publish Directory | `.` |

3. Add a **Redirect/Rewrite** rule so the bare address opens the login page:
   Source `/`, Destination `/login.html`, Action **Redirect**.

Your live demo is `https://carewell.onrender.com`.

If Render gives you different names than the ones above (for example, a name was already taken), use your
real addresses everywhere: in `LIVE_API`, `ML_SERVICE_URL`, `API_PUBLIC_URL`, `CLIENT_ORIGIN` and `FRONTEND_URL`.

## 6. Before every demo

1. Open `https://carewell-ml.onrender.com/health` and `https://carewell-api.onrender.com/health`.
   Wait until both show a response (up to a minute each).
2. Then open the website. A booking made while the ML service is still asleep shows "Not scored".

## Updating later

Push to GitHub: Render redeploys automatically. If you retrain the model, commit the new
`model.joblib` and `model_meta.json`.
