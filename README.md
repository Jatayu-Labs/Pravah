# Pravah — AI-Based Flash Flood Prediction & Early Warning System

Watershed-scale flash flood risk forecasting and early warning prototype for hilly regions of India, piloted across **144 sub-watershed cells (~5 km)** in the **Uttarakhand** belt (Chamoli, Rudraprayag, Uttarkashi).

---

## Architecture

```mermaid
flowchart LR
    A1[Open-Meteo<br/>Forecast + Soil Moisture + ERA5] --> B1[Ingest Worker<br/>node-cron every 30m]
    A2[Static Terrain<br/>Elevation, Slope, Relief, Drainage] --> D1[(Supabase<br/>Postgres + PostGIS)]
    B1 --> B2[Feature Builder]
    B2 --> M1[FastAPI ML Sidecar<br/>XGBoost predict_proba]
    M1 --> B3[Hybrid Risk Engine<br/>0.6 ML + 0.4 Rules]
    B2 --> B3
    B3 --> D1
    B3 --> B4[Alert Dispatcher<br/>Upward + 3h Cooldown]
    B4 --> T[Telegram Bot API]
    D1 --> B5[Fastify REST API]
    D1 -. Realtime .-> C1[Next.js + MapLibre 3D Earth & Terrain]
    B5 --> C1
```

## Repo Structure

```text
/apps
  /web          # Next.js 15 App Router, MapLibre GL 3D Earth & Terrain, Recharts, VengeanceUI
  /api          # Node.js Fastify API, Open-Meteo ingest cron, hybrid risk engine, alerts, replay
  /ml           # Python FastAPI service, XGBoost training pipeline, model.pkl, metrics.json
/scripts
  schema.sql        # Supabase Postgres + PostGIS + Realtime schema
  apply_schema.py   # Applies schema.sql to DATABASE_URL
  build_zones.py    # Generates 144 pilot cells + terrain features
  fetch_events.py   # Seeds 25 historical events + builds ERA5 training CSV
/docs
  SYSTEM_ARCH.md    # System architecture & TRD
  SCHEMA_ER.md      # Database ER diagram & SQL
  PHASES.md         # Hackathon build phases
```

---

## Quick Start

### 1. Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase & Telegram values:

```bash
cp .env.example .env
```

```env
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon-or-publishable-key>
DATABASE_URL=postgresql://postgres:<password>@db.<project>.supabase.co:5432/postgres

NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-or-publishable-key>
NEXT_PUBLIC_API_URL=http://localhost:4000

PORT=4000
USE_ML=true
ML_SERVICE_URL=http://127.0.0.1:8000
TELEGRAM_BOT_TOKEN=<botfather-token>
```

---

### Option A: Run Everything with Docker (Recommended for Teammates)

Make sure Docker Desktop / Docker Engine is running and `.env` is configured.

```bash
# Build and start ml (8000), api (4000), and web (3000)
docker compose up --build
```

> If your machine uses the legacy standalone Compose binary, run `docker-compose up --build`.

Once containers are healthy:
- **Dashboard:** http://localhost:3000
- **Node API:** http://localhost:4000/api/health
- **ML Sidecar:** http://localhost:8000/health

*(If your Supabase database is brand new and empty, run the one-time DB seeding scripts below before or after starting Docker.)*

---

### Option B: Run Locally Without Docker

#### 1. Install dependencies & seed Supabase (one-time)

```bash
npm install
pip install -r apps/ml/requirements.txt psycopg2-binary requests python-dotenv

python scripts/apply_schema.py
python scripts/build_zones.py
python scripts/fetch_events.py
python apps/ml/train.py
```

#### 2. Start all 3 services in separate terminals

```bash
# Terminal 1: Python XGBoost ML sidecar (port 8000)
npm run dev:ml

# Terminal 2: Node.js Fastify API + Cron Worker (port 4000)
npm run dev:api

# Terminal 3: Next.js 3D Earth & Terrain Dashboard (port 3000)
npm run dev:web
```

Open **http://localhost:3000**.

---

## Key API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | API health check |
| `GET` | `/api/zones` | GeoJSON FeatureCollection of all 144 zones with latest risk |
| `GET` | `/api/zones/:id` | Zone terrain + 72h weather/risk history + factor attribution |
| `GET` | `/api/risk/latest` | Compact latest risk ranking |
| `GET` | `/api/ml/status` | XGBoost sidecar status + validation metrics |
| `POST` | `/api/subscribe` | Subscribe Telegram chat ID to a zone |
| `GET` | `/api/alerts` | Fired alert log & subscriber count |
| `POST` | `/api/internal/alerts/test` | Trigger a demo `red` alert on a zone |
| `GET` | `/api/events` | Historical events list |
| `POST` | `/api/replay` | `{ event_id }` — runs isolated 14-frame storm replay (`is_replay = true`) |
| `POST` | `/api/internal/run` | Manually trigger ingest + hybrid risk pipeline |

---

## 3-Minute Demo Script

1. **Live 3D Earth & Terrain (`3D Terrain` tab):** Switch between **Earth** (Esri satellite + labels), **Topo**, and **Dark**, or click **3D Earth** to view the 3D globe and zoom back into the Uttarakhand valleys. Click any 5 km cell to inspect slope, elevation, 24–72h rainfall trend, and factor attribution.
2. **Hybrid AI Transparency (`AI & Architecture` tab):** Show the live pipeline graph (`0.6 * XGBoost + 0.4 * Rules`), time-aware holdout metrics, and top learned features (`rain_24h`, `forecast_6h`, `soil_moisture`).
3. **Demo-Safe Storm Replay:** Pick **Kedarnath Catastrophe 2013** or **Chamoli Rishiganga Flood 2021** in the **Historical Event Replay** bar and click **Simulate Replay**. Play or scrub the 14-frame timeline to watch cells escalate `Green -> Yellow -> Orange -> Red` without polluting live data.
4. **Early Warning Loop (`Alerts` tab):** Click **Trigger Test Red Alert** to log a `RED` warning and dispatch to subscribed Telegram contacts.
