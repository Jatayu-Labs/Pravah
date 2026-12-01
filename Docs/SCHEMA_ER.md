# SCHEMA & ER DIAGRAM — Flash Flood Early Warning System

> Supabase (Postgres + PostGIS). Hackathon-level: small, flat, easy to seed. Companion to `SYSTEM_ARCH.md` and `PHASES.md`.

## 1. ER Diagram

```mermaid
erDiagram
    ZONES ||--o{ WEATHER_SNAPSHOTS : has
    ZONES ||--o{ RISK_SNAPSHOTS : has
    ZONES ||--o{ ALERTS : triggers
    ZONES ||--o{ SUBSCRIBERS : "watched by"
    ZONES ||--o{ EVENTS : "occurred in"
    RISK_SNAPSHOTS ||--o| ALERTS : "may cause"
    PIPELINE_RUNS ||--o{ WEATHER_SNAPSHOTS : produced
    PIPELINE_RUNS ||--o{ RISK_SNAPSHOTS : produced
    EVENTS ||--o{ RISK_SNAPSHOTS : "replayed as"

    ZONES {
        uuid id PK
        text name
        text region
        geometry geom
        geometry centroid
        float elevation_mean
        float slope_mean
        float slope_max
        float relief
        float drainage_density
    }

    WEATHER_SNAPSHOTS {
        bigint id PK
        uuid zone_id FK
        bigint run_id FK
        timestamptz ts
        float rain_1h
        float rain_3h
        float rain_6h
        float rain_24h
        float rain_72h
        float soil_moisture
        float forecast_6h
        float forecast_12h
        float forecast_24h
    }

    RISK_SNAPSHOTS {
        bigint id PK
        uuid zone_id FK
        bigint run_id FK
        uuid event_id FK
        timestamptz ts
        float ml_prob
        float rule_score
        float risk_score
        text level
        jsonb factors
        boolean is_replay
    }

    ALERTS {
        bigint id PK
        uuid zone_id FK
        bigint risk_snapshot_id FK
        timestamptz ts
        text level
        text message
        int recipients
    }

    SUBSCRIBERS {
        uuid id PK
        uuid zone_id FK
        text channel
        text contact
        boolean active
        timestamptz created_at
    }

    EVENTS {
        uuid id PK
        uuid zone_id FK
        text name
        date event_date
        timestamptz window_start
        timestamptz window_end
        text event_type
        text source
        boolean used_for_training
    }

    PIPELINE_RUNS {
        bigint id PK
        timestamptz started_at
        timestamptz finished_at
        text status
        int zones_processed
        text error
    }
```

**Table purposes at a glance**

| Table | Purpose |
|---|---|
| `zones` | Pilot-region grid cells/watersheds + static terrain features |
| `weather_snapshots` | Time series of rainfall, soil moisture, forecast per zone |
| `risk_snapshots` | Computed risk (ML + rules) per zone per run; also stores replay output |
| `alerts` | Log of alerts sent (also used for dedupe/cooldown) |
| `subscribers` | Who gets alerts for which zone |
| `events` | Known historical flash flood events, used for ML training and replay |
| `pipeline_runs` | Run log for debugging the cron pipeline |

---

## 2. SQL (run in Supabase SQL editor)

```sql
-- Extensions
create extension if not exists postgis;
create extension if not exists "uuid-ossp";

-- ZONES -------------------------------------------------------------
create table zones (
  id               uuid primary key default uuid_generate_v4(),
  name             text not null,
  region           text,                               -- e.g. 'Chamoli'
  geom             geometry(Polygon, 4326) not null,
  centroid         geometry(Point, 4326) not null,
  elevation_mean   float,
  slope_mean       float,
  slope_max        float,
  relief           float,
  drainage_density float,
  created_at       timestamptz default now()
);
create index zones_geom_gix     on zones using gist (geom);
create index zones_centroid_gix on zones using gist (centroid);

-- PIPELINE RUNS -----------------------------------------------------
create table pipeline_runs (
  id               bigserial primary key,
  started_at       timestamptz default now(),
  finished_at      timestamptz,
  status           text check (status in ('running','success','failed')) default 'running',
  zones_processed  int default 0,
  error            text
);

-- EVENTS (historical; training + replay) ----------------------------
create table events (
  id                uuid primary key default uuid_generate_v4(),
  zone_id           uuid references zones(id) on delete set null,
  name              text not null,                      -- e.g. 'Chamoli 2021'
  event_date        date,
  window_start      timestamptz not null,
  window_end        timestamptz not null,
  event_type        text check (event_type in ('flash_flood','cloudburst','landslide_flood')),
  source            text,                               -- NDMA / news / GFD
  used_for_training boolean default true
);

-- WEATHER SNAPSHOTS -------------------------------------------------
create table weather_snapshots (
  id            bigserial primary key,
  zone_id       uuid not null references zones(id) on delete cascade,
  run_id        bigint references pipeline_runs(id) on delete set null,
  ts            timestamptz not null,
  rain_1h       float,
  rain_3h       float,
  rain_6h       float,
  rain_24h      float,
  rain_72h      float,
  soil_moisture float,
  forecast_6h   float,
  forecast_12h  float,
  forecast_24h  float,
  unique (zone_id, ts)
);
create index weather_zone_ts_idx on weather_snapshots (zone_id, ts desc);

-- RISK SNAPSHOTS ----------------------------------------------------
create table risk_snapshots (
  id          bigserial primary key,
  zone_id     uuid not null references zones(id) on delete cascade,
  run_id      bigint references pipeline_runs(id) on delete set null,
  event_id    uuid references events(id) on delete set null,   -- set only for replays
  ts          timestamptz not null,
  ml_prob     float,
  rule_score  float,
  risk_score  float not null,
  level       text not null check (level in ('green','yellow','orange','red')),
  factors     jsonb,                                  -- {"rain_3h":0.31,"slope":0.22,...}
  is_replay   boolean default false
);
create index risk_zone_ts_idx on risk_snapshots (zone_id, ts desc);
create index risk_replay_idx  on risk_snapshots (event_id, ts) where is_replay;

-- ALERTS ------------------------------------------------------------
create table alerts (
  id                 bigserial primary key,
  zone_id            uuid not null references zones(id) on delete cascade,
  risk_snapshot_id   bigint references risk_snapshots(id) on delete set null,
  ts                 timestamptz default now(),
  level              text not null check (level in ('orange','red')),
  message            text not null,
  recipients         int default 0
);
create index alerts_zone_ts_idx on alerts (zone_id, ts desc);   -- cooldown lookups

-- SUBSCRIBERS -------------------------------------------------------
create table subscribers (
  id          uuid primary key default uuid_generate_v4(),
  zone_id     uuid not null references zones(id) on delete cascade,
  channel     text not null check (channel in ('telegram','email','webpush')),
  contact     text not null,                          -- telegram chat_id / email / push endpoint
  active      boolean default true,
  created_at  timestamptz default now(),
  unique (zone_id, channel, contact)
);

-- LATEST RISK VIEW (what the map reads) -----------------------------
create or replace view zone_latest_risk as
select distinct on (z.id)
  z.id, z.name, z.region, z.geom,
  r.risk_score, r.level, r.factors, r.ts as risk_ts
from zones z
left join risk_snapshots r
  on r.zone_id = z.id and r.is_replay = false
order by z.id, r.ts desc;

-- REALTIME ----------------------------------------------------------
alter publication supabase_realtime add table risk_snapshots;
```

---

## 3. Notes & Conventions

- **SRID:** everything in `4326` (WGS84), matches Open-Meteo and MapLibre.
- **GeoJSON for the map:** `select id, name, level, risk_score, st_asgeojson(geom)::json as geometry from zone_latest_risk;`
- **Levels** are stored lowercase strings, thresholds live in code (not DB) so you can tune fast during the hackathon.
- **Replay isolation:** replay output uses `is_replay = true` + `event_id`, so it never pollutes the live map view.
- **Alert cooldown:** before sending, check `alerts` for the same `zone_id` in the last ~3h.
- **Dedupe weather rows:** `unique (zone_id, ts)` + `upsert` in the ingest worker.
- **Retention:** no cleanup needed for a hackathon. If volume grows, delete `weather_snapshots` older than 30 days.

## 4. Security (hackathon-level)

- Reads via API only (service role key stays server-side, never in the browser).
- If the web app queries Supabase directly, enable RLS with **public read** on `zones`, `risk_snapshots` and **no public access** to `subscribers`, `alerts`, `pipeline_runs`.

```sql
alter table zones           enable row level security;
alter table risk_snapshots  enable row level security;
create policy "public read zones" on zones          for select using (true);
create policy "public read risk"  on risk_snapshots for select using (is_replay = false or is_replay = true);

alter table subscribers enable row level security;   -- no policies = no public access
alter table alerts      enable row level security;
```

## 5. Seed Order

1. `zones` (from `scripts/build_zones.py`)
2. `events` (from `scripts/fetch_events.py`)
3. First `pipeline_runs` row → `weather_snapshots` → `risk_snapshots`
4. Test `subscribers` row with your own Telegram chat ID
