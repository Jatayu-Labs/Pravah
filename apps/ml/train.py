"""Train XGBoost flash-flood risk classifier with a time-aware split and save model.pkl + metrics.json."""

import json
from pathlib import Path
import joblib
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from xgboost import XGBClassifier

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "training_data.csv"
MODEL_PATH = BASE_DIR / "model.pkl"
METRICS_PATH = BASE_DIR / "metrics.json"

FEATURES = [
    "rain_1h",
    "rain_3h",
    "rain_6h",
    "rain_24h",
    "rain_72h",
    "soil_moisture",
    "forecast_6h",
    "forecast_12h",
    "forecast_24h",
    "elevation_mean",
    "slope_mean",
    "slope_max",
    "relief",
    "drainage_density",
]


def main() -> None:
    df = pd.read_csv(DATA_PATH).sort_values("event_date").reset_index(drop=True)
    X = df[FEATURES]
    y = df["label"].astype(int)

    # Time-aware 75/25 split (oldest 75% train, newest 25% holdout)
    split_idx = int(len(df) * 0.75)
    X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
    y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]

    pos_cnt = max(1, int(y_train.sum()))
    neg_cnt = max(1, int((1 - y_train).sum()))
    scale_pos_weight = neg_cnt / pos_cnt

    clf = XGBClassifier(
        n_estimators=120,
        max_depth=3,
        learning_rate=0.08,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
    )
    clf.fit(X_train, y_train)

    y_prob = clf.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)

    # Fit final production artifact on full curated dataset after recording honest holdout metrics
    final_clf = XGBClassifier(
        n_estimators=120,
        max_depth=3,
        learning_rate=0.08,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=max(1, int((1 - y).sum())) / max(1, int(y.sum())),
        eval_metric="logloss",
        random_state=42,
    )
    final_clf.fit(X, y)

    importances = {
        feat: round(float(imp), 4)
        for feat, imp in zip(FEATURES, final_clf.feature_importances_)
    }
    sorted_importances = dict(
        sorted(importances.items(), key=lambda kv: kv[1], reverse=True)
    )

    metrics = {
        "model": "XGBClassifier",
        "rows_total": int(len(df)),
        "positives": int(y.sum()),
        "negatives": int((1 - y).sum()),
        "split": "time_aware_75_25",
        "holdout_rows": int(len(y_test)),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 3),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 3),
        "f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 3),
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 3),
        "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 3) if len(set(y_test)) > 1 else None,
        "feature_importances": sorted_importances,
        "disclaimer": "Prototype trained on small historical Uttarakhand/Himachal event set; rule layer provides physical bounds.",
    }

    joblib.dump({"model": final_clf, "features": FEATURES}, MODEL_PATH)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(f"Saved model -> {MODEL_PATH}")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
