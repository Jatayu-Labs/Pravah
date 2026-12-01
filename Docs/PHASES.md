# PHASES — Flash Flood Early Warning System (Hackathon Build Plan)

> Companion to `SYSTEM_ARCH.md`. Time-boxed for a ~36–48h hackathon. Each phase ends with something **demoable**. If a phase slips, cut from the bottom of the priority list, never skip phase order.

## Overview

| # | Phase | Output | Time | Depends on |
|---|---|---|---|---|
| 0 | Setup | Skeleton runs end-to-end ("hello zones") | 2–3h | — |
| 1 | Data layer | Zones + live weather in Supabase | 5–6h | 0 |
| 2 | Risk engine v1 (rules) | Risk levels per zone, no ML yet | 3–4h | 1 |
| 3 | Dashboard | 3D map with live risk | 6–8h | 2 |
| 4 | ML layer | XGBoost blended into score | 6–8h | 2 (parallel with 3) |
| 5 | Alerts | Telegram alerts on level change | 3–4h | 2 |
| 6 | Replay + polish | Demo-proof, pitch-ready | 4–6h | 3, 5 |

```mermaid
gantt
    dateFormat  HH
    axisFormat  %Hh
    section Core
    P0 Setup            :p0, 00, 3h
    P1 Data layer       :p1, after p0, 6h
    P2 Risk engine      :p2, after p1, 4h
    section Parallel
    P3 Dashboard        :p3, after p2, 8h
    P4 ML layer         :p4, after p2, 8h
    P5 Alerts           :p5, after p2, 4h
    section Finish
    P6 Replay + polish  :p6, after p3, 6h
```

**Suggested split for a team of 3–4:**
- **Frontend:** P0 web skeleton → P3 → P6 UI
- **Backend:** P0 API → P1 ingest → P2 → P5
- **ML/Data:** zone + terrain prep (P1) → P4 → replay datasets (P6)

---

## Phase 0 — Setup (2–3h)

**Goal:** Everything boots and talks to each other.

- [ ] Monorepo: `/apps/web`, `/apps/api`, `/apps/ml`, `/scripts`, `/docs`
- [ ] Supabase project created, **PostGIS enabled** (`create extension postgis;`)
- [ ] Next.js (App Router, TS, Tailwind) running locally
- [ ] Node API (Fastify/Express) with `/health`
- [ ] `.env` wired: Supabase URL/keys, Telegram token (placeholder)
- [ ] Deploy stubs: Vercel (web), Render/Railway (api)

**Done when:** `web` fetches `/api/health` from `api` and renders "OK".

---

## Phase 1 — Data Layer (5–6h)

**Goal:** Zones with terrain features exist; weather flows in automatically.

- [ ] Pick pilot bounding box (Uttarakhand: Chamoli / Rudraprayag / Uttarkashi)
- [ ] `scripts/build_zones.py`: generate 5 km grid (swap to watersheds only if time remains)
- [ ] Compute per-zone terrain: elevation mean, slope mean/max, relief, drainage density (from DEM)
- [ ] Apply schema from `SCHEMA_ER.md`, seed `zones`
- [ ] Ingest worker (`node-cron`, every 30–60 min):
  - Open-Meteo hourly rainfall, soil moisture, forecast for each zone centroid
  - Batch requests (multi-location) to stay under rate limits
- [ ] Write `weather_snapshots` rows with 1h/3h/6h/24h/72h accumulations + forecast totals
- [ ] Log each run to `pipeline_runs`

**Done when:** `select count(*) from weather_snapshots` grows every cycle and zones have non-null terrain values.

**Gotchas:** Cache Open-Meteo responses during dev. Pre-compute terrain once, don't recompute on each run.

---

## Phase 2 — Risk Engine v1, Rules Only (3–4h)

**Goal:** Working end-to-end product *without ML*. This is your safety net.

- [ ] Feature builder: assemble features per zone from latest `weather_snapshots` + static terrain
- [ ] Rule score = intensity-duration threshold × terrain susceptibility × soil saturation multiplier
- [ ] Map score → level (Green < 0.30, Yellow 0.30–0.50, Orange 0.50–0.75, Red > 0.75)
- [ ] Write `risk_snapshots` with `factors` jsonb (top contributors for UI)
- [ ] Endpoints: `GET /api/zones`, `GET /api/zones/:id`, `GET /api/risk/latest`
- [ ] Manual trigger: `POST /api/internal/run`

**Done when:** `GET /api/zones` returns GeoJSON with a risk level per zone, and levels visibly change when you feed a heavy-rain test input.

---

## Phase 3 — Dashboard (6–8h)

**Goal:** The thing judges will actually look at.

- [ ] MapLibre GL map, **3D terrain + hillshade**, pitched camera on pilot region
- [ ] Zone polygons colored by risk level, hover tooltip
- [ ] Right-side panel on click: risk score, level, 24–72h trend (Recharts), factor breakdown
- [ ] Supabase Realtime subscription on `risk_snapshots` → live color updates
- [ ] Legend + "last updated" indicator
- [ ] Alert subscribe form (zone + Telegram handle) → `POST /api/subscribe`
- [ ] Mobile-responsive pass (judges will open it on phones)

**Done when:** Triggering `/api/internal/run` changes colors on the map without refresh.

---

## Phase 4 — ML Layer (6–8h, parallel with P3)

**Goal:** Add the "AI" in the project name, honestly.

- [ ] `scripts/fetch_events.py`: collect ~20–50 known flash flood/cloudburst events (location, date) from NDMA reports, news, Global Flood Database
- [ ] Pull ERA5 rainfall for event windows via Open-Meteo archive; build positives
- [ ] Sample negatives: random non-event windows in the same zones
- [ ] Train XGBoost/LightGBM (time-aware split, report precision/recall, don't oversell accuracy)
- [ ] Save `model.pkl`; FastAPI `/predict` takes feature JSON → probability
- [ ] Node risk engine calls `/predict`, blends: `0.6 * ml + 0.4 * rule`
- [ ] Feature importance → fill `factors` jsonb
- [ ] Feature flag `USE_ML=false` fallback to rules only

**Done when:** `risk_snapshots.ml_prob` populated and the blend visibly changes scores vs rules-only.

**Gotcha:** Small, imbalanced dataset. Say so in the pitch. Judges respect honesty more than a fake 98% accuracy.

---

## Phase 5 — Alerts (3–4h)

**Goal:** Close the loop: prediction → human gets a message.

- [ ] Telegram bot (BotFather), `/start <zone>` subscribe or link from dashboard
- [ ] Dispatcher runs after each risk computation
- [ ] Trigger only on **level change upward** to Orange/Red (dedupe, cooldown ~3h per zone)
- [ ] Message: zone name, level, 24h forecast rain, plain-language advice, map link
- [ ] Write every alert to `alerts` table
- [ ] Optional: web push / email via Resend

**Done when:** Forcing a zone to Red sends a real Telegram message to your phone within ~10s.

---

## Phase 6 — Replay + Polish (4–6h)

**Goal:** Demo can't fail, pitch lands.

- [ ] `POST /api/replay {event_id}`: runs pipeline over historical weather for a past event, writes timestamped snapshots flagged `is_replay = true`
- [ ] Dashboard time slider / play button to animate Yellow → Orange → Red
- [ ] Pick 1–2 replay events with clear rainfall spikes (tune thresholds on them)
- [ ] Landing page: hero + CTA (optional 3D globe zoom into Uttarakhand, only if time remains)
- [ ] README with architecture diagram, setup, env vars
- [ ] Pitch deck (6–8 slides) + 3-minute demo script rehearsed twice
- [ ] Backup: screen-recorded demo video

**Done when:** You can run the full demo offline-ish: replay → map flips → Telegram alert, in under 3 minutes.

---

## Priority Cuts (cut from top when behind schedule)

1. 3D globe landing hero
2. Email / web push (keep Telegram)
3. Watershed polygons (keep grid)
4. SHAP-style explanations (keep top-feature list)
5. ML (keep rules, show trained notebook as "ML-ready")

**Never cut:** map dashboard, live risk pipeline, one working alert, replay mode.

---

## Milestone Checkpoints

| Checkpoint | Time | Must have |
|---|---|---|
| M1 | ~T+9h | Zones + weather flowing into DB |
| M2 | ~T+13h | Rule-based risk served via API |
| M3 | ~T+22h | Map shows live risk in 3D |
| M4 | ~T+30h | ML blended + Telegram alert working |
| M5 | ~T+36h | Replay + pitch rehearsed, deployed |

If you miss a checkpoint by more than 2h, apply the next cut from the list above.
