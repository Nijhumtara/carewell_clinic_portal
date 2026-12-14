"""
No-show risk API, called only by the Node backend (never by the browser).

    uvicorn app:app --port 8000

POST /predict  (header X-Api-Key: <ML_API_KEY>)
  body:   {"leadDays": 12, "weekday": 2, "age": 34, "prevAppointments": 3, "prevNoShows": 1}
  answer: {"score": 0.31, "label": "high", "modelVersion": "gradient_boosting-20261208"}
"""
import json
import os
import secrets
from pathlib import Path
from typing import Optional

import joblib
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator

HERE = Path(__file__).parent
load_dotenv(HERE / ".env")

model = joblib.load(HERE / "model.joblib")
meta = json.loads((HERE / "model_meta.json").read_text())
FEATURES = meta["features"]
THRESHOLDS = meta["thresholds"]
API_KEY = os.environ.get("ML_API_KEY", "")

app = FastAPI(title="Carewell no-show model")


class Features(BaseModel):
    leadDays: int = Field(ge=0, le=730)
    weekday: int = Field(ge=0, le=6)  # 0 = Monday
    age: Optional[float] = Field(default=None, ge=0, le=120)
    prevAppointments: int = Field(default=0, ge=0)
    prevNoShows: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def history_is_consistent(self):
        if self.prevNoShows > self.prevAppointments:
            raise ValueError("prevNoShows cannot be larger than prevAppointments")
        return self


def label_for(score: float) -> str:
    if score >= THRESHOLDS["high"]:
        return "high"
    if score >= THRESHOLDS["medium"]:
        return "medium"
    return "low"


@app.get("/health")
def health():
    return {"ok": True, "modelVersion": meta["modelVersion"], "features": FEATURES, "test": meta.get("test")}


@app.post("/predict")
def predict(f: Features, x_api_key: Optional[str] = Header(default=None)):
    if not API_KEY or not secrets.compare_digest(x_api_key or "", API_KEY):
        raise HTTPException(status_code=401, detail="Bad or missing X-Api-Key")
    row = pd.DataFrame([f.model_dump()])[FEATURES]
    row["age"] = row["age"].astype(float)  # None -> NaN, which the model knows how to handle
    score = float(model.predict_proba(row)[0, 1])
    return {"score": round(score, 4), "label": label_for(score), "modelVersion": meta["modelVersion"]}
