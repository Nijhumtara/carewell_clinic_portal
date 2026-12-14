"""
Trains the no-show model on the Kaggle "Medical Appointment No Shows" data
(KaggleV2-May-2016.csv) and saves model.joblib + model_meta.json for app.py.

    python train.py --data KaggleV2-May-2016.csv

The five features are built EXACTLY like backend/src/services/risk.js builds them,
so the model sees the same kind of numbers at booking time as during training:

    leadDays          calendar days from booking to the visit (same day = 0)
    weekday           weekday of the visit, 0 = Monday ... 6 = Sunday
    age               years (missing -> handled by the model)
    prevAppointments  earlier visits of this patient whose outcome was known at booking time
    prevNoShows       how many of those were no-shows

Left out on purpose:
  - hour: AppointmentDay in this dataset has no time (always 00:00), so nothing to learn
  - SMS_received: recorded after booking and confounded with long lead times; we don't know it at booking
  - Gender, Neighbourhood, Scholarship, health flags: the Carewell app doesn't collect them

Splits are grouped by PatientId (60/20/20): the same patient never appears in both
training and testing, so the scores aren't inflated by memorising patients.
"""
import argparse
import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

FEATURES = ["leadDays", "weekday", "age", "prevAppointments", "prevNoShows"]
SEED = 42


def build_dataset(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    scheduled = pd.to_datetime(df["ScheduledDay"]).dt.tz_localize(None).dt.normalize()
    visit = pd.to_datetime(df["AppointmentDay"]).dt.tz_localize(None).dt.normalize()

    out = pd.DataFrame({
        "patientId": df["PatientId"].astype("int64"),
        "scheduled": scheduled,
        "visit": visit,
        "leadDays": (visit - scheduled).dt.days,
        "weekday": visit.dt.dayofweek,  # 0 = Monday, matches risk.js
        "age": df["Age"].where(df["Age"].between(0, 115)),  # -1 and 115+ are data errors -> missing
        "noShow": (df["No-show"] == "Yes").astype(int),
    })
    before = len(out)
    out = out[out["leadDays"] >= 0].reset_index(drop=True)  # booked after the visit: impossible rows
    print(f"Dropped {before - len(out)} rows with negative lead time")

    # History known at booking time: earlier visits (visit day < this booking day) of the same patient
    prev_appts = np.zeros(len(out), dtype=int)
    prev_noshows = np.zeros(len(out), dtype=int)
    for _, idx in out.groupby("patientId").indices.items():
        g = out.iloc[idx].sort_values("visit")
        days = g["visit"].to_numpy()
        cum_ns = np.concatenate([[0], np.cumsum(g["noShow"].to_numpy())])
        n_before = np.searchsorted(days, out.loc[idx, "scheduled"].to_numpy(), side="left")
        prev_appts[idx] = n_before
        prev_noshows[idx] = cum_ns[n_before]
    out["prevAppointments"] = prev_appts
    out["prevNoShows"] = prev_noshows
    return out


def candidates():
    return {
        "logistic_regression": Pipeline([
            ("impute", SimpleImputer(strategy="median")),
            ("scale", StandardScaler()),
            ("model", LogisticRegression(max_iter=1000)),
        ]),
        "gradient_boosting": Pipeline([
            ("model", HistGradientBoostingClassifier(  # handles missing age by itself
                max_iter=300, learning_rate=0.05, max_leaf_nodes=31, random_state=SEED)),
        ]),
    }


def evaluate(y, p):
    return {"roc_auc": round(roc_auc_score(y, p), 4), "pr_auc": round(average_precision_score(y, p), 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="KaggleV2-May-2016.csv")
    ap.add_argument("--out", default="model.joblib")
    args = ap.parse_args()

    data = build_dataset(args.data)
    X, y, groups = data[FEATURES], data["noShow"], data["patientId"]
    print(f"{len(data)} appointments, {groups.nunique()} patients, no-show rate {y.mean():.1%}")

    # 60% train / 20% validation (model choice + thresholds) / 20% test (final numbers only)
    rest_idx, test_idx = next(GroupShuffleSplit(1, test_size=0.2, random_state=SEED).split(X, y, groups))
    tr, va = next(GroupShuffleSplit(1, test_size=0.25, random_state=SEED).split(
        X.iloc[rest_idx], y.iloc[rest_idx], groups.iloc[rest_idx]))
    train_idx, val_idx = rest_idx[tr], rest_idx[va]

    results, fitted = {}, {}
    for name, pipe in candidates().items():
        pipe.fit(X.iloc[train_idx], y.iloc[train_idx])
        results[name] = evaluate(y.iloc[val_idx], pipe.predict_proba(X.iloc[val_idx])[:, 1])
        fitted[name] = pipe
        print(f"validation {name}: {results[name]}")

    best = max(results, key=lambda n: results[n]["pr_auc"])
    model = fitted[best]

    # Risk bands from the validation scores: top 20% = high, next 30% = medium, rest = low
    val_scores = model.predict_proba(X.iloc[val_idx])[:, 1]
    thresholds = {"high": float(np.quantile(val_scores, 0.80)), "medium": float(np.quantile(val_scores, 0.50))}

    # Final, untouched test set
    test_scores = model.predict_proba(X.iloc[test_idx])[:, 1]
    y_test = y.iloc[test_idx].to_numpy()
    band = np.where(test_scores >= thresholds["high"], "high",
                    np.where(test_scores >= thresholds["medium"], "medium", "low"))
    bands = {b: {"share": round(float((band == b).mean()), 3),
                 "no_show_rate": round(float(y_test[band == b].mean()), 3) if (band == b).any() else None}
             for b in ["low", "medium", "high"]}

    version = f"{best}-{datetime.now(timezone.utc):%Y%m%d}"
    meta = {
        "modelVersion": version,
        "features": FEATURES,
        "thresholds": thresholds,
        "validation": results,
        "test": evaluate(y_test, test_scores),
        "test_base_rate": round(float(y_test.mean()), 4),
        "test_bands": bands,
        "rows": {"train": len(train_idx), "validation": len(val_idx), "test": len(test_idx)},
    }
    joblib.dump(model, args.out)
    with open("model_meta.json", "w") as f:
        json.dump(meta, f, indent=2)
    print(json.dumps(meta, indent=2))
    print(f"Saved {args.out} and model_meta.json")


if __name__ == "__main__":
    main()
