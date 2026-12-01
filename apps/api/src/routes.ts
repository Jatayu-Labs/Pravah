import type { FastifyInstance } from 'fastify';
import { pool } from './db.js';
import { runIngest } from './ingest.js';
import { runRiskEngine } from './risk.js';
import { isTelegramConfigured, triggerTestAlert } from './alerts.js';
import { listReplayEvents, runReplay } from './replay.js';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  // GeoJSON FeatureCollection of all zones with latest risk + terrain
  app.get('/api/zones', async () => {
    const res = await pool.query(`
      select
        z.id,
        z.name,
        z.region,
        z.elevation_mean,
        z.slope_mean,
        z.slope_max,
        z.relief,
        z.drainage_density,
        ST_AsGeoJSON(z.geom)::json as geometry,
        ST_Y(z.centroid) as lat,
        ST_X(z.centroid) as lon,
        coalesce(r.risk_score, 0) as risk_score,
        coalesce(r.level, 'green') as level,
        coalesce(r.factors, '{}'::jsonb) as factors,
        r.risk_ts
      from zone_latest_risk r
      right join zones z on z.id = r.id
      order by z.name
    `);

    const features = res.rows.map((row) => ({
      type: 'Feature' as const,
      id: row.id,
      geometry: row.geometry,
      properties: {
        id: row.id,
        name: row.name,
        region: row.region,
        lat: row.lat,
        lon: row.lon,
        elevation_mean: row.elevation_mean,
        slope_mean: row.slope_mean,
        slope_max: row.slope_max,
        relief: row.relief,
        drainage_density: row.drainage_density,
        risk_score: row.risk_score,
        level: row.level,
        factors: row.factors,
        risk_ts: row.risk_ts,
      },
    }));

    return {
      type: 'FeatureCollection',
      features,
    };
  });

  // Compact latest risk for all zones
  app.get('/api/risk/latest', async () => {
    const res = await pool.query(`
      select
        id,
        name,
        region,
        coalesce(risk_score, 0) as risk_score,
        coalesce(level, 'green') as level,
        coalesce(factors, '{}'::jsonb) as factors,
        risk_ts
      from zone_latest_risk
      order by risk_score desc nulls last, name
    `);
    return { zones: res.rows };
  });

  // Zone detail + 72h weather & risk history + latest factors
  app.get<{ Params: { id: string } }>('/api/zones/:id', async (req, reply) => {
    const { id } = req.params;
    const zoneRes = await pool.query(
      `select
        id, name, region,
        ST_Y(centroid) as lat, ST_X(centroid) as lon,
        elevation_mean, slope_mean, slope_max, relief, drainage_density
       from zones where id = $1`,
      [id]
    );

    if (zoneRes.rows.length === 0) {
      return reply.code(404).send({ error: 'Zone not found' });
    }

    const [weatherRes, riskRes] = await Promise.all([
      pool.query(
        `select ts, rain_1h, rain_3h, rain_6h, rain_24h, rain_72h,
                soil_moisture, forecast_6h, forecast_12h, forecast_24h
         from weather_snapshots
         where zone_id = $1 and ts >= now() - interval '72 hours'
         order by ts asc`,
        [id]
      ),
      pool.query(
        `select ts, ml_prob, rule_score, risk_score, level, factors
         from risk_snapshots
         where zone_id = $1 and is_replay = false
           and ts >= now() - interval '72 hours'
         order by ts asc`,
        [id]
      ),
    ]);

    const latestRisk = riskRes.rows[riskRes.rows.length - 1] ?? null;
    const latestWeather = weatherRes.rows[weatherRes.rows.length - 1] ?? null;

    return {
      zone: zoneRes.rows[0],
      latest_risk: latestRisk,
      latest_weather: latestWeather,
      weather_history: weatherRes.rows,
      risk_history: riskRes.rows,
    };
  });

  // Subscribe to zone alerts (Telegram / email / webpush)
  app.post<{
    Body: { channel?: string; contact?: string; zone_id?: string };
  }>('/api/subscribe', async (req, reply) => {
    const channel = (req.body?.channel ?? 'telegram').toLowerCase();
    const contact = req.body?.contact?.trim();
    const zoneId = req.body?.zone_id;

    if (!contact || !zoneId) {
      return reply.code(400).send({ error: 'zone_id and contact are required' });
    }
    if (!['telegram', 'email', 'webpush'].includes(channel)) {
      return reply.code(400).send({ error: 'Invalid channel' });
    }

    const res = await pool.query(
      `insert into subscribers (zone_id, channel, contact, active)
       values ($1, $2, $3, true)
       on conflict (zone_id, channel, contact) do update set active = true
       returning id, zone_id, channel, contact, active, created_at`,
      [zoneId, channel, contact]
    );

    return reply.code(201).send({ status: 'subscribed', subscriber: res.rows[0] });
  });

  // ML sidecar status & training metrics
  app.get('/api/ml/status', async () => {
    const enabled = process.env.USE_ML === 'true';
    const mlUrl = process.env.ML_SERVICE_URL ?? 'http://127.0.0.1:8000';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const resp = await fetch(`${mlUrl}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!resp.ok) {
        return { enabled, reachable: false, status: `HTTP ${resp.status}` };
      }
      const data = await resp.json();
      return { enabled, reachable: true, ...data };
    } catch {
      return { enabled, reachable: false, status: 'offline' };
    }
  });

  // Recent fired alerts & active subscriber count
  app.get('/api/alerts', async () => {
    const [alertsRes, subsRes] = await Promise.all([
      pool.query(`
        select a.id, a.zone_id, z.name as zone_name, z.region,
               a.ts, a.level, a.message, a.recipients
        from alerts a
        join zones z on z.id = a.zone_id
        order by a.ts desc
        limit 50
      `),
      pool.query<{ count: string }>(
        `select count(*) from subscribers where active = true`
      ),
    ]);
    return {
      telegram_configured: isTelegramConfigured(),
      active_subscribers: Number(subsRes.rows[0]?.count ?? 0),
      alerts: alertsRes.rows,
    };
  });

  // Trigger a Red test alert on a zone (demo helper)
  app.post<{ Body?: { zone_id?: string }; Querystring?: { zone_id?: string } }>(
    '/api/internal/alerts/test',
    async (req) => {
      const zoneId = req.body?.zone_id ?? req.query?.zone_id;
      const result = await triggerTestAlert(zoneId);
      return { status: 'OK', ...result };
    }
  );

  // List historical events available for replay
  app.get('/api/events', async () => {
    const events = await listReplayEvents();
    return { events };
  });

  // Run historical replay (isolated with is_replay = true)
  app.post<{ Body?: { event_id?: string } }>(
    '/api/replay',
    async (req, reply) => {
      const eventId = req.body?.event_id;
      if (!eventId) {
        return reply.code(400).send({ error: 'event_id is required' });
      }
      const result = await runReplay(eventId);
      return { status: 'OK', ...result };
    }
  );

  // Manual trigger: ingest + risk engine (supports ?skipIngest=true)
  app.post<{ Querystring: { skipIngest?: string } }>(
    '/api/internal/run',
    async (req) => {
      const skipIngest = req.query.skipIngest === 'true';
      let ingestResult: { runId: number; zonesProcessed: number } | null = null;
      if (!skipIngest) {
        ingestResult = await runIngest();
      }
      const riskResult = await runRiskEngine(ingestResult?.runId);
      return {
        status: 'OK',
        ingest: ingestResult,
        risk: riskResult,
      };
    }
  );
}
