import json
from pathlib import Path
import joblib
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model.pkl"
METRICS_PATH = BASE_DIR / "metrics.json"

app = FastAPI(title="Pravah ML Service", version="0.2.0")

artifact = joblib.load(MODEL_PATH) if MODEL_PATH.exists() else None
metrics_cache = (
    json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    if METRICS_PATH.exists()
    else None
)

# Physical scaling denominators for local SHAP-lite attribution
FEATURE_NORMS = {
    "rain_1h": 30.0,
    "rain_3h": 50.0,
    "rain_6h": 75.0,
    "rain_24h": 110.0,
    "rain_72h": 160.0,
    "soil_moisture": 0.45,
    "forecast_6h": 30.0,
    "forecast_12h": 50.0,
    "forecast_24h": 80.0,
    "elevation_mean": 4500.0,
    "slope_mean": 35.0,
    "slope_max": 50.0,
    "relief": 1200.0,
    "drainage_density": 3.5,
}


class PredictRequest(BaseModel):
    rain_1h: float = 0.0
    rain_3h: float = 0.0
    rain_6h: float = 0.0
    rain_24h: float = 0.0
    rain_72h: float = 0.0
    soil_moisture: float = 0.0
    forecast_6h: float = 0.0
    forecast_12h: float = 0.0
    forecast_24h: float = 0.0
    elevation_mean: float = 0.0
    slope_mean: float = 0.0
    slope_max: float = 0.0
    relief: float = 0.0
    drainage_density: float = 0.0


@app.get("/health")
def health():
    return {
        "status": "OK",
        "service": "pravah-ml",
        "model_loaded": artifact is not None,
        "metrics": metrics_cache,
    }


@app.get("/metrics")
def get_metrics():
    return metrics_cache or {"error": "Model metrics not found"}


@app.post("/predict")
def predict(req: PredictRequest):
    if artifact is None:
        return {"ml_prob": 0.0, "model": "untrained", "factors": {}}

    model = artifact["model"]
    features = artifact["features"]
    payload = req.model_dump()
    row_df = pd.DataFrame([[payload[f] for f in features]], columns=features)

    prob = float(model.predict_proba(row_df)[0][1])

    # Local SHAP-lite attribution: global feature importance * normalized input signal
    raw_contrib = {}
    for feat, imp in zip(features, model.feature_importances_):
        norm = FEATURE_NORMS.get(feat, 1.0)
        signal = min(1.5, max(0.05, float(payload[feat]) / norm))
        raw_contrib[feat] = float(imp) * signal

    total = sum(raw_contrib.values()) or 1.0
    top_factors = {
        k: round(v / total, 3)
        for k, v in sorted(raw_contrib.items(), key=lambda kv: kv[1], reverse=True)[:7]
    }

    return {
        "ml_prob": round(prob, 4),
        "model": "xgboost",
        "factors": top_factors,
    }
