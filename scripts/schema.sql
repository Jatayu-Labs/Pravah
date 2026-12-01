-- Extensions
create extension if not exists postgis;
create extension if not exists "uuid-ossp";

-- ZONES -------------------------------------------------------------
create table if not exists zones (
  id               uuid primary key default uuid_generate_v4(),
  name             text not null,
  region           text,
  geom             geometry(Polygon, 4326) not null,
  centroid         geometry(Point, 4326) not null,
  elevation_mean   float,
  slope_mean       float,
  slope_max        float,
  relief           float,
  drainage_density float,
  created_at       timestamptz default now()
);
create index if not exists zones_geom_gix     on zones using gist (geom);
create index if not exists zones_centroid_gix on zones using gist (centroid);

-- PIPELINE RUNS -----------------------------------------------------
create table if not exists pipeline_runs (
  id               bigserial primary key,
  started_at       timestamptz default now(),
  finished_at      timestamptz,
  status           text check (status in ('running','success','failed')) default 'running',
  zones_processed  int default 0,
  error            text
);

-- EVENTS (historical; training + replay) ----------------------------
create table if not exists events (
  id                uuid primary key default uuid_generate_v4(),
  zone_id           uuid references zones(id) on delete set null,
  name              text not null,
  event_date        date,
  window_start      timestamptz not null,
  window_end        timestamptz not null,
  event_type        text check (event_type in ('flash_flood','cloudburst','landslide_flood')),
  source            text,
  used_for_training boolean default true
);

-- WEATHER SNAPSHOTS -------------------------------------------------
create table if not exists weather_snapshots (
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
create index if not exists weather_zone_ts_idx on weather_snapshots (zone_id, ts desc);

-- RISK SNAPSHOTS ----------------------------------------------------
create table if not exists risk_snapshots (
  id          bigserial primary key,
  zone_id     uuid not null references zones(id) on delete cascade,
  run_id      bigint references pipeline_runs(id) on delete set null,
  event_id    uuid references events(id) on delete set null,
  ts          timestamptz not null,
  ml_prob     float,
  rule_score  float,
  risk_score  float not null,
  level       text not null check (level in ('green','yellow','orange','red')),
  factors     jsonb,
  is_replay   boolean default false
);
create index if not exists risk_zone_ts_idx on risk_snapshots (zone_id, ts desc);
create index if not exists risk_replay_idx  on risk_snapshots (event_id, ts) where is_replay;

-- ALERTS ------------------------------------------------------------
create table if not exists alerts (
  id                 bigserial primary key,
  zone_id            uuid not null references zones(id) on delete cascade,
  risk_snapshot_id   bigint references risk_snapshots(id) on delete set null,
  ts                 timestamptz default now(),
  level              text not null check (level in ('orange','red')),
  message            text not null,
  recipients         int default 0
);
create index if not exists alerts_zone_ts_idx on alerts (zone_id, ts desc);

-- SUBSCRIBERS -------------------------------------------------------
create table if not exists subscribers (
  id          uuid primary key default uuid_generate_v4(),
  zone_id     uuid not null references zones(id) on delete cascade,
  channel     text not null check (channel in ('telegram','email','webpush')),
  contact     text not null,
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
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'risk_snapshots'
  ) then
    alter publication supabase_realtime add table risk_snapshots;
  end if;
end $$;
