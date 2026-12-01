import { pool } from './db.js';

interface ZoneRow {
  id: string;
  lat: number;
  lon: number;
}

interface OpenMeteoLocationResponse {
  hourly?: {
    time: string[];
    precipitation: (number | null)[];
    soil_moisture_0_to_7cm: (number | null)[];
  };
}

const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const BATCH_SIZE = 40;

function sumSlice(arr: (number | null)[], start: number, end: number): number {
  let total = 0;
  for (let i = Math.max(0, start); i < Math.min(arr.length, end); i++) {
    total += arr[i] ?? 0;
  }
  return Math.round(total * 100) / 100;
}

function findCurrentHourIndex(times: string[]): number {
  const nowHourIso = new Date().toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const idx = times.findIndex((t) => t.startsWith(nowHourIso));
  return idx >= 0 ? idx : Math.max(0, times.length - 48);
}

async function fetchBatch(zones: ZoneRow[]): Promise<OpenMeteoLocationResponse[]> {
  const lats = zones.map((z) => z.lat.toFixed(4)).join(',');
  const lons = zones.map((z) => z.lon.toFixed(4)).join(',');
  const url = `${OPEN_METEO_FORECAST_URL}?latitude=${lats}&longitude=${lons}&hourly=precipitation,soil_moisture_0_to_7cm&past_days=3&forecast_days=2&timezone=UTC`;

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Open-Meteo HTTP ${resp.status}: ${await resp.text()}`);
  }
  const data = await resp.json();
  return Array.isArray(data) ? data : [data];
}

export async function runIngest(): Promise<{ runId: number; zonesProcessed: number }> {
  const runRes = await pool.query<{ id: number }>(
    `insert into pipeline_runs (status) values ('running') returning id`
  );
  const runId = runRes.rows[0].id;

  try {
    const zonesRes = await pool.query<ZoneRow>(
      `select id, ST_Y(centroid) as lat, ST_X(centroid) as lon from zones order by name`
    );
    const zones = zonesRes.rows;
    let zonesProcessed = 0;

    for (let i = 0; i < zones.length; i += BATCH_SIZE) {
      const batch = zones.slice(i, i + BATCH_SIZE);
      const responses = await fetchBatch(batch);

      for (let j = 0; j < batch.length; j++) {
        const zone = batch[j];
        const hourly = responses[j]?.hourly;
        if (!hourly || !hourly.time?.length) continue;

        const idx = findCurrentHourIndex(hourly.time);
        const tsIso = `${hourly.time[idx]}:00Z`;
        const precip = hourly.precipitation ?? [];
        const soil = hourly.soil_moisture_0_to_7cm ?? [];

        const rain1h = sumSlice(precip, idx, idx + 1);
        const rain3h = sumSlice(precip, idx - 2, idx + 1);
        const rain6h = sumSlice(precip, idx - 5, idx + 1);
        const rain24h = sumSlice(precip, idx - 23, idx + 1);
        const rain72h = sumSlice(precip, idx - 71, idx + 1);
        const soilMoisture = soil[idx] ?? 0;

        const forecast6h = sumSlice(precip, idx + 1, idx + 7);
        const forecast12h = sumSlice(precip, idx + 1, idx + 13);
        const forecast24h = sumSlice(precip, idx + 1, idx + 25);

        await pool.query(
          `insert into weather_snapshots (
            zone_id, run_id, ts,
            rain_1h, rain_3h, rain_6h, rain_24h, rain_72h,
            soil_moisture, forecast_6h, forecast_12h, forecast_24h
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          on conflict (zone_id, ts) do update set
            run_id = excluded.run_id,
            rain_1h = excluded.rain_1h,
            rain_3h = excluded.rain_3h,
            rain_6h = excluded.rain_6h,
            rain_24h = excluded.rain_24h,
            rain_72h = excluded.rain_72h,
            soil_moisture = excluded.soil_moisture,
            forecast_6h = excluded.forecast_6h,
            forecast_12h = excluded.forecast_12h,
            forecast_24h = excluded.forecast_24h`,
          [
            zone.id,
            runId,
            tsIso,
            rain1h,
            rain3h,
            rain6h,
            rain24h,
            rain72h,
            soilMoisture,
            forecast6h,
            forecast12h,
            forecast24h,
          ]
        );
        zonesProcessed++;
      }
    }

    await pool.query(
      `update pipeline_runs set status = 'success', zones_processed = $1, finished_at = now() where id = $2`,
      [zonesProcessed, runId]
    );
    return { runId, zonesProcessed };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await pool.query(
      `update pipeline_runs set status = 'failed', error = $1, finished_at = now() where id = $2`,
      [message, runId]
    );
    throw err;
  }
}
