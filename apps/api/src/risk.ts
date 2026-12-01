import { pool } from './db.js';
import { dispatchAlerts, type ScoredSnapshotInput } from './alerts.js';

export type RiskLevel = 'green' | 'yellow' | 'orange' | 'red';

export interface ZoneWeatherRow {
  zone_id: string;
  name: string;
  region: string;
  elevation_mean: number;
  slope_mean: number;
  slope_max: number;
  relief: number;
  drainage_density: number;
  weather_ts: string;
  rain_1h: number;
  rain_3h: number;
  rain_6h: number;
  rain_24h: number;
  rain_72h: number;
  soil_moisture: number;
  forecast_6h: number;
  forecast_12h: number;
  forecast_24h: number;
}

export interface RiskResult {
  zoneId: string;
  ruleScore: number;
  mlProb: number | null;
  riskScore: number;
  level: RiskLevel;
  factors: Record<string, number>;
}

interface MlPredictResponse {
  ml_prob: number;
  model: string;
  factors?: Record<string, number>;
}

async function fetchMlPrediction(row: ZoneWeatherRow): Promise<MlPredictResponse | null> {
  if (process.env.USE_ML !== 'true') return null;
  const mlUrl = process.env.ML_SERVICE_URL ?? 'http://127.0.0.1:8000';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(`${mlUrl}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        rain_1h: row.rain_1h,
        rain_3h: row.rain_3h,
        rain_6h: row.rain_6h,
        rain_24h: row.rain_24h,
        rain_72h: row.rain_72h,
        soil_moisture: row.soil_moisture,
        forecast_6h: row.forecast_6h,
        forecast_12h: row.forecast_12h,
        forecast_24h: row.forecast_24h,
        elevation_mean: row.elevation_mean,
        slope_mean: row.slope_mean,
        slope_max: row.slope_max,
        relief: row.relief,
        drainage_density: row.drainage_density,
      }),
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return (await resp.json()) as MlPredictResponse;
  } catch {
    return null;
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function scoreToLevel(score: number): RiskLevel {
  if (score > 0.75) return 'red';
  if (score >= 0.5) return 'orange';
  if (score >= 0.3) return 'yellow';
  return 'green';
}

/**
 * Compute rule-based flash flood risk from latest weather + static terrain features.
 * Formula: intensity-duration rain index * terrain susceptibility * soil saturation multiplier,
 * normalized into [0, 1] with per-factor contributions for UI explainability.
 */
export function computeRuleRisk(row: ZoneWeatherRow): RiskResult {
  // 1. Rainfall intensity-duration components (normalized to cloudburst/flash-flood thresholds)
  const r1h = clamp01(row.rain_1h / 30);      // 30 mm/1h = extreme
  const r3h = clamp01(row.rain_3h / 50);      // 50 mm/3h = threshold
  const r24h = clamp01(row.rain_24h / 100);   // 100 mm/24h = threshold
  const f24h = clamp01(row.forecast_24h / 80);

  const rainIndex = 0.30 * r1h + 0.35 * r3h + 0.20 * r24h + 0.15 * f24h;

  // 2. Terrain susceptibility (0.5 .. 1.35)
  const slopeNorm = clamp01(row.slope_mean / 35);
  const reliefNorm = clamp01(row.relief / 1200);
  const drainNorm = clamp01((row.drainage_density - 1.0) / 2.5);
  const terrainSusceptibility = 0.55 + 0.80 * (0.5 * slopeNorm + 0.3 * reliefNorm + 0.2 * drainNorm);

  // 3. Antecedent soil saturation multiplier (0.75 .. 1.30)
  const soilNorm = clamp01(row.soil_moisture / 0.45);
  const api72Norm = clamp01(row.rain_72h / 150);
  const soilMultiplier = 0.75 + 0.55 * (0.65 * soilNorm + 0.35 * api72Norm);

  const rawScore = rainIndex * terrainSusceptibility * soilMultiplier;
  const ruleScore = Math.round(clamp01(rawScore) * 1000) / 1000;

  // Factor contributions (sum ~ 1.0 when active, or proportional weights)
  const rawFactors: Record<string, number> = {
    rain_3h: r3h * 0.35,
    rain_1h: r1h * 0.30,
    rain_24h: r24h * 0.20,
    forecast_24h: f24h * 0.15,
    slope_mean: slopeNorm * 0.25,
    soil_moisture: soilNorm * 0.20,
    relief: reliefNorm * 0.15,
  };
  const factorSum = Object.values(rawFactors).reduce((a, b) => a + b, 0) || 1;
  const factors: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawFactors)) {
    factors[k] = Math.round((v / factorSum) * 1000) / 1000;
  }

  return {
    zoneId: row.zone_id,
    ruleScore,
    mlProb: null,
    riskScore: ruleScore,
    level: scoreToLevel(ruleScore),
    factors,
  };
}

export async function runRiskEngine(runId?: number): Promise<{
  runId: number;
  zonesScored: number;
  levelCounts: Record<RiskLevel, number>;
  alertsFired: number;
  totalDelivered: number;
}> {
  let activeRunId = runId;
  let createdRun = false;

  if (!activeRunId) {
    const runRes = await pool.query<{ id: number }>(
      `insert into pipeline_runs (status) values ('running') returning id`
    );
    activeRunId = runRes.rows[0].id;
    createdRun = true;
  }

  try {
    const res = await pool.query<ZoneWeatherRow>(`
      select distinct on (z.id)
        z.id as zone_id,
        z.name,
        z.region,
        coalesce(z.elevation_mean, 0) as elevation_mean,
        coalesce(z.slope_mean, 0) as slope_mean,
        coalesce(z.slope_max, 0) as slope_max,
        coalesce(z.relief, 0) as relief,
        coalesce(z.drainage_density, 0) as drainage_density,
        w.ts as weather_ts,
        coalesce(w.rain_1h, 0) as rain_1h,
        coalesce(w.rain_3h, 0) as rain_3h,
        coalesce(w.rain_6h, 0) as rain_6h,
        coalesce(w.rain_24h, 0) as rain_24h,
        coalesce(w.rain_72h, 0) as rain_72h,
        coalesce(w.soil_moisture, 0) as soil_moisture,
        coalesce(w.forecast_6h, 0) as forecast_6h,
        coalesce(w.forecast_12h, 0) as forecast_12h,
        coalesce(w.forecast_24h, 0) as forecast_24h
      from zones z
      inner join weather_snapshots w on w.zone_id = z.id
      order by z.id, w.ts desc
    `);

    const levelCounts: Record<RiskLevel, number> = {
      green: 0,
      yellow: 0,
      orange: 0,
      red: 0,
    };

    let mlAvailable = process.env.USE_ML === 'true';
    const scoredForAlerts: ScoredSnapshotInput[] = [];

    for (const row of res.rows) {
      const risk = computeRuleRisk(row);
      let mlProb: number | null = null;
      let finalScore = risk.riskScore;
      let finalFactors = risk.factors;

      if (mlAvailable) {
        const mlPred = await fetchMlPrediction(row);
        if (mlPred && typeof mlPred.ml_prob === 'number') {
          mlProb = Math.round(clamp01(mlPred.ml_prob) * 1000) / 1000;
          finalScore = Math.round(clamp01(0.6 * mlProb + 0.4 * risk.ruleScore) * 1000) / 1000;
          if (mlPred.factors && Object.keys(mlPred.factors).length > 0) {
            finalFactors = mlPred.factors;
          }
        } else {
          // Stop hammering ML sidecar for this run if unreachable
          mlAvailable = false;
        }
      }

      const finalLevel = scoreToLevel(finalScore);
      levelCounts[finalLevel]++;

      const insRes = await pool.query<{ id: number }>(
        `insert into risk_snapshots (
          zone_id, run_id, ts, ml_prob, rule_score, risk_score, level, factors, is_replay
        ) values ($1, $2, now(), $3, $4, $5, $6, $7::jsonb, false)
        returning id`,
        [
          risk.zoneId,
          activeRunId,
          mlProb,
          risk.ruleScore,
          finalScore,
          finalLevel,
          JSON.stringify(finalFactors),
        ]
      );

      if (finalLevel === 'orange' || finalLevel === 'red') {
        scoredForAlerts.push({
          snapshotId: insRes.rows[0].id,
          zoneId: row.zone_id,
          zoneName: row.name,
          region: row.region,
          level: finalLevel,
          riskScore: finalScore,
          rain3h: row.rain_3h,
          forecast24h: row.forecast_24h,
        });
      }
    }

    const alertStats = await dispatchAlerts(scoredForAlerts);

    if (createdRun) {
      await pool.query(
        `update pipeline_runs set status = 'success', zones_processed = $1, finished_at = now() where id = $2`,
        [res.rows.length, activeRunId]
      );
    }

    return {
      runId: activeRunId,
      zonesScored: res.rows.length,
      levelCounts,
      alertsFired: alertStats.alertsFired,
      totalDelivered: alertStats.totalDelivered,
    };
  } catch (err) {
    if (createdRun) {
      const message = err instanceof Error ? err.message : String(err);
      await pool.query(
        `update pipeline_runs set status = 'failed', error = $1, finished_at = now() where id = $2`,
        [message, activeRunId]
      );
    }
    throw err;
  }
}
