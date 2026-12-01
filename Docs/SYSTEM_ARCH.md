# AI-Based Flash Flood Prediction & Early Warning System — Hilly Regions of India

> Hackathon prototype. Not production grade. Optimized for: **working demo > completeness**.

---

## 1. Problem & POC

**Problem:** Flash floods in hilly regions come from intense short-duration rainfall + steep slopes + narrow valleys. Warning lead time is tiny, and national alerts are too coarse (district-level) to be actionable.

**POC statement:** Given live/forecast rainfall + static terrain features, predict flash flood risk (next 6–24h) for **small watershed-level zones** in one pilot region, show it on an interactive map, and push alerts when risk crosses a threshold.

**Pilot region:** Uttarakhand (Chamoli / Rudraprayag / Uttarkashi belt). One region only. Add Himachal as a "scalable" slide, not code.

**POC success criteria (demo checklist):**
- [ ] Live rainfall + forecast ingested automatically for pilot zones
- [ ] Each zone gets a risk score + level (Green / Yellow / Orange / Red)
- [ ] Map dashboard shows zones colored by risk, with 3D terrain
- [ ] Clicking a zone shows why (rainfall, soil moisture, slope, forecast)
- [ ] Threshold breach triggers a real alert (Telegram / web push) during the demo
- [ ] A "replay" button simulates a past event (e.g. Kedarnath 2013 / Chamoli 2021 style rainfall) so the demo doesn't depend on live weather

**Non-goals:** real sensor hardware, user accounts at scale, mobile app, production SLAs, multi-state coverage.

---

## 2. Architecture

```mermaid
flowchart LR
    subgraph Sources
      A1[Open-Meteo<br/>forecast + ERA5 + soil moisture]
      A2[Static terrain<br/>DEM slope, elevation, drainage]
      A3[Optional: IMD / GPM IMERG]
    end

    subgraph Backend [Node.js API + Worker]
      B1[Ingest Worker<br/>node-cron, every 30-60 min]
      B2[Feature Builder]
      B3[Risk Engine<br/>rules + ML score]
      B4[Alert Dispatcher]
      B5[REST API]
    end

    subgraph ML [Python FastAPI sidecar]
      M1[XGBoost model<br/>predict_proba]
    end

    subgraph DB [Supabase]
      D1[(Postgres + PostGIS)]
      D2[Realtime]
    end

    subgraph Client [Next.js]
      C1[Map Dashboard<br/>MapLibre 3D terrain]
      C2[Zone detail + charts]
      C3[Alert subscribe]
    end

    A1 --> B1
    A2 --> D1
    B1 --> B2 --> M1 --> B3
    B2 --> B3
    B3 --> D1
    B3 --> B4
    B4 --> T[Telegram bot / Web push / Email]
    D1 --> B5 --> C1
    D2 --> C1
    C3 --> B5
```

**Flow in one line:** cron pulls weather → builds features per zone → ML + rule score → saves to Supabase → realtime pushes to map → alert fires if threshold crossed.

### Key design decisions

| Decision | Choice | Why |
|---|---|---|
| Frontend | Next.js (App Router) | Fast to ship, Vercel deploy |
| Backend | Node.js (Express/Fastify) in same monorepo | Your stack; simple REST + cron worker |
| ML | Python FastAPI sidecar (tiny) | XGBoost/sklearn ecosystem is Python. Alternative: export to ONNX and use `onnxruntime-node` to stay Node-only |
| Database | **Supabase** (Postgres + PostGIS) | Yes, needed: zones are geometries, risk is time series, realtime is free. Supabase supports PostGIS |
| Weather data | Open-Meteo | Free, no API key, hourly rainfall + soil moisture + forecast + historical |
| Terrain | Precomputed offline (SRTM/Copernicus DEM → slope, elevation per zone) | Static, so compute once with a script and store in DB |
| Alerts | Telegram bot + web push | Zero-cost, works instantly in demo. SMS (India DLT rules) is a pain, mention as future |
| Map | MapLibre GL JS with 3D terrain | See globe section below |

### 3D globe: should you add it?

**Short answer: use a 3D *terrain* map, not a globe.**

- A globe is great for continental/global scale. Your problem is watershed-scale in the Himalayas, where the globe adds nothing.
- **MapLibre GL with terrain + hillshade** actually shows steep slopes and valleys, which is the *story* of the project. Judges see why hills = danger.
- Optional: use a globe only on the landing page hero (rotate to India, zoom into Uttarakhand, then transition into the dashboard). Cheap wow factor, 1 hour max. Do it last, only if time remains.
- Avoid CesiumJS / deck.gl globe for the core. Heavier, slower to integrate.

---

## 3. TRD (Technical Requirements)

### 3.1 Functional requirements

| ID | Requirement |
|---|---|
| F1 | Ingest hourly rainfall, forecast (next 24–48h), soil moisture for each zone centroid |
| F2 | Compute features per zone (rain accumulations, antecedent rainfall, soil moisture, terrain) |
| F3 | Produce risk score (0–1) and level per zone every 30–60 min |
| F4 | Dashboard map with risk-colored zones, 3D terrain, time slider |
| F5 | Zone detail panel: current risk, 24h trend, contributing factors |
| F6 | Alert on level change to Orange/Red; users can subscribe by zone |
| F7 | Replay mode for a historical event (demo-safe) |

### 3.2 Non-functional (hackathon-level)

- Pipeline latency under 2 min per run for ~50–200 zones
- Dashboard loads under 3s on decent wifi
- Everything deployable with free tiers (Vercel + Supabase + Railway/Render)
- No auth for viewing. Subscribing needs only a Telegram chat ID

### 3.3 Zones

- Pilot: ~50–150 sub-watershed polygons (from HydroSHEDS/HydroBASINS or a simple grid of ~5 km cells if time is short)
- **Shortcut:** start with a 5 km hex/grid over the pilot region. Swap to watersheds only if time remains
- Store as PostGIS `geometry(Polygon, 4326)` + centroid

### 3.4 Risk engine (hybrid, intentionally simple)

Flash flood labeled data is scarce. So don't depend on ML alone:

```
risk_score = 0.6 * ml_probability + 0.4 * rule_score
```

**Rule score:** rainfall intensity-duration threshold (e.g. >50 mm/3h or >100 mm/24h) × susceptibility index (slope, elevation, drainage) × soil saturation multiplier.

**ML model:** XGBoost/LightGBM classifier.

| Feature group | Features |
|---|---|
| Rainfall | 1h, 3h, 6h, 24h, 72h accumulations; max hourly intensity |
| Forecast | next 6h, 12h, 24h rainfall totals |
| Antecedent | 7-day antecedent precipitation index (API7), soil moisture (surface + 0–7cm) |
| Terrain (static) | mean slope, max slope, elevation, relief, drainage density / stream proximity |

**Training labels (honest approach):**
1. Collect ~20–50 known flash flood / cloudburst events in Uttarakhand/Himachal (news, NDMA reports, Global Flood Database, published event lists)
2. Pull ERA5 rainfall around those dates/locations via Open-Meteo archive
3. Positives = event windows, negatives = random non-event windows in the same zones
4. State clearly in the pitch: *prototype trained on a small event set, rule layer provides robustness*

| Level | Score | Action |
|---|---|---|
| Green | < 0.30 | Normal |
| Yellow | 0.30–0.50 | Watch |
| Orange | 0.50–0.75 | Alert subscribers |
| Red | > 0.75 | Urgent alert |

(Tune thresholds on the replay events so the demo looks sane.)

### 3.5 Data model (Supabase / Postgres + PostGIS)

```sql
zones (
  id uuid pk, name text, geom geometry(Polygon,4326), centroid geometry(Point,4326),
  elevation_mean float, slope_mean float, slope_max float, drainage_density float
)

weather_snapshots (
  id bigserial pk, zone_id fk, ts timestamptz,
  rain_1h float, rain_3h float, rain_6h float, rain_24h float, rain_72h float,
  soil_moisture float, forecast_6h float, forecast_12h float, forecast_24h float
)

risk_snapshots (
  id bigserial pk, zone_id fk, ts timestamptz,
  ml_prob float, rule_score float, risk_score float, level text,
  factors jsonb   -- top contributing features for the UI
)

alerts (
  id bigserial pk, zone_id fk, ts timestamptz, level text, message text
)

subscribers (
  id uuid pk, channel text, contact text, zone_id fk, created_at timestamptz
)
```

Enable **Realtime** on `risk_snapshots` so the map updates live.

### 3.6 API (Node)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/zones` | GeoJSON of zones with latest risk |
| GET | `/api/zones/:id` | Detail + last 24–72h history + factors |
| GET | `/api/risk/latest` | Compact latest risk for all zones |
| POST | `/api/subscribe` | `{channel, contact, zone_id}` |
| POST | `/api/replay` | `{event_id}` runs the pipeline on historical data |
| POST | `/api/internal/run` | Manually trigger pipeline (demo helper) |
| (ML) POST | `/predict` | FastAPI: features in, probability out |

### 3.7 Tech stack summary

- **Frontend:** Next.js, TypeScript, Tailwind, MapLibre GL JS, Recharts
- **Backend:** Node.js + Fastify/Express, node-cron, Supabase JS client
- **ML:** Python, FastAPI, XGBoost, pandas
- **DB:** Supabase (Postgres + PostGIS + Realtime)
- **Alerts:** Telegram Bot API, Web Push (optional), Resend email (optional)
- **Hosting:** Vercel (web), Render/Railway (API + ML), Supabase (DB)

### 3.8 Repo structure

```
/apps
  /web          # Next.js dashboard
  /api          # Node API + cron worker
  /ml           # FastAPI + training notebook + model.pkl
/scripts
  build_zones.py      # generate zones + terrain features, seed Supabase
  fetch_events.py     # historical event data for training/replay
/docs
  SYSTEM_ARCH.md
```

### 3.9 Risks & mitigations

| Risk | Mitigation |
|---|---|
| Not enough labeled flood data | Hybrid rule + ML, replay with known events, be upfront in pitch |
| Weather API is quiet during demo | Replay mode with a real historical event |
| Zone/terrain prep eats time | Use a 5 km grid first, watersheds later |
| ML sidecar adds deploy complexity | Fallback: ship rule engine only, ML optional flag |
| Alert channel failure live | Pre-record a backup, keep Telegram bot tested |

---

## 4. Phases of Completion

> Time-boxed for a ~36–48h hackathon. Compress proportionally if shorter.

| Phase | Goal | Deliverables | Time |
|---|---|---|---|
| **0. Setup** | Skeleton running | Monorepo, Supabase project + PostGIS, Next.js + Node boot, env wiring | 2–3h |
| **1. Data layer** | Zones + weather in DB | `build_zones.py` seeds zones + terrain; ingest worker pulls Open-Meteo per zone; `weather_snapshots` filling | 5–6h |
| **2. Risk engine v1 (rules)** | End-to-end without ML | Feature builder, rule score, levels written to `risk_snapshots`. **Demoable on its own** | 3–4h |
| **3. Dashboard** | Visible product | MapLibre 3D terrain, zones colored by risk, zone detail panel, realtime updates | 6–8h |
| **4. ML layer** | Add the "AI" | Event dataset, XGBoost train, FastAPI `/predict`, blend with rule score, factor explanations (feature importance / SHAP-lite) | 6–8h |
| **5. Alerts** | Early warning loop | Telegram bot, subscribe flow, dispatcher on level change, dedupe | 3–4h |
| **6. Replay + polish** | Demo-proof | Replay mode, risk timeline slider, landing page (optional globe hero), pitch deck, README | 4–6h |

### Priority cuts if time runs short (cut from the bottom)

1. ~~Globe hero~~
2. ~~Email / web push~~ (keep Telegram)
3. ~~Watershed polygons~~ (keep grid)
4. ~~SHAP explanations~~ (keep top feature list)
5. ~~ML~~ (keep rules; call it "ML-ready" and show the trained notebook)

**Never cut:** map dashboard, live risk pipeline, one working alert, replay mode.

---

## 5. Demo Script (3 min)

1. **Problem (20s):** hilly terrain + cloudbursts + coarse warnings
2. **Live dashboard (40s):** 3D terrain, zones colored by risk, show live data refresh
3. **Zone drill-down (30s):** why this zone is Orange: rainfall, soil saturation, slope
4. **Replay (50s):** run a past event, watch zones flip Yellow → Orange → Red
5. **Alert (30s):** Telegram message hits a phone on stage
6. **Scale + future (10s):** more states, IMD/CWC gauges, IoT sensors, SMS/CAP alerts

---

## 6. Future Scope (slide only, no code)

- IoT river-level / rain-gauge sensors in the loop
- IMD radar + satellite nowcasting (GPM IMERG)
- LSTM / graph neural net over the river network
- CAP / SMS / cell broadcast integration with state disaster authorities
- Multi-language alerts (Hindi, Garhwali, regional)
- Community reporting for ground truth
