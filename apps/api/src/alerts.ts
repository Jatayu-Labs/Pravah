import { pool } from './db.js';
import type { RiskLevel } from './risk.js';

export interface ScoredSnapshotInput {
  snapshotId: number;
  zoneId: string;
  zoneName: string;
  region: string;
  level: RiskLevel;
  riskScore: number;
  rain3h: number;
  forecast24h: number;
}

const LEVEL_RANK: Record<RiskLevel, number> = {
  green: 0,
  yellow: 1,
  orange: 2,
  red: 3,
};

export function isTelegramConfigured(): boolean {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  return Boolean(token && token !== 'your-telegram-bot-token' && token.includes(':'));
}

export async function sendTelegramMessage(
  chatId: string,
  text: string
): Promise<{ sent: boolean; error?: string }> {
  if (!isTelegramConfigured()) {
    return { sent: false, error: 'TELEGRAM_BOT_TOKEN not configured' };
  }
  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      return { sent: false, error: `Telegram HTTP ${resp.status}: ${body}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function buildAlertMessage(input: ScoredSnapshotInput): string {
  const webBase = process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000';
  const isRed = input.level === 'red';
  const badge = isRed ? 'URGENT FLASH FLOOD WARNING (RED)' : 'FLASH FLOOD ALERT (ORANGE)';
  const advice = isRed
    ? 'Avoid riverbanks, nalas, and steep valley roads immediately. Move to higher safe ground.'
    : 'Stay alert near mountain streams and low-lying valleys. Monitor local advisories.';

  return [
    `${badge}`,
    `Zone: ${input.zoneName} (${input.region})`,
    `Risk Score: ${input.riskScore.toFixed(2)} | 3h Rain: ${input.rain3h.toFixed(1)} mm | 24h Forecast: ${input.forecast24h.toFixed(1)} mm`,
    `Action: ${advice}`,
    `Map: ${webBase}/?zone=${input.zoneId}`,
  ].join('\n');
}

async function sendAlertForSnapshot(
  item: ScoredSnapshotInput,
  bypassChecks = false
): Promise<{ fired: boolean; alertId?: number; recipients: number; reason?: string }> {
  if (item.level !== 'orange' && item.level !== 'red') {
    return { fired: false, recipients: 0, reason: 'level_below_orange' };
  }

  if (!bypassChecks) {
    // 1. Check upward level change vs previous non-replay snapshot
    const prevRes = await pool.query<{ level: RiskLevel }>(
      `select level from risk_snapshots
       where zone_id = $1 and is_replay = false and id < $2
       order by ts desc, id desc
       limit 1`,
      [item.zoneId, item.snapshotId]
    );
    const prevLevel = prevRes.rows[0]?.level ?? 'green';
    if (LEVEL_RANK[item.level] <= LEVEL_RANK[prevLevel]) {
      return { fired: false, recipients: 0, reason: 'no_upward_change' };
    }

    // 2. Check ~3h cooldown per zone
    const coolRes = await pool.query<{ id: number }>(
      `select id from alerts
       where zone_id = $1 and ts >= now() - interval '3 hours'
       order by ts desc
       limit 1`,
      [item.zoneId]
    );
    if (coolRes.rows.length > 0) {
      return { fired: false, recipients: 0, reason: 'cooldown_active' };
    }
  }

  const message = buildAlertMessage(item);

  // Fetch active Telegram subscribers for this zone
  const subRes = await pool.query<{ contact: string }>(
    `select contact from subscribers
     where zone_id = $1 and channel = 'telegram' and active = true`,
    [item.zoneId]
  );

  let delivered = 0;
  for (const sub of subRes.rows) {
    const res = await sendTelegramMessage(sub.contact, message);
    if (res.sent) delivered++;
  }

  const alertRes = await pool.query<{ id: number }>(
    `insert into alerts (zone_id, risk_snapshot_id, level, message, recipients)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [item.zoneId, item.snapshotId, item.level, message, delivered]
  );

  return {
    fired: true,
    alertId: alertRes.rows[0].id,
    recipients: delivered,
  };
}

export async function dispatchAlerts(
  snapshots: ScoredSnapshotInput[]
): Promise<{ alertsFired: number; totalDelivered: number }> {
  let alertsFired = 0;
  let totalDelivered = 0;

  for (const item of snapshots) {
    if (item.level !== 'orange' && item.level !== 'red') continue;
    const res = await sendAlertForSnapshot(item, false);
    if (res.fired) {
      alertsFired++;
      totalDelivered += res.recipients;
    }
  }

  return { alertsFired, totalDelivered };
}

export async function triggerTestAlert(zoneId?: string): Promise<{
  zone: { id: string; name: string; region: string };
  alertId: number;
  recipients: number;
  telegramConfigured: boolean;
  message: string;
}> {
  const zRes = zoneId
    ? await pool.query<{ id: string; name: string; region: string }>(
        `select id, name, region from zones where id = $1`,
        [zoneId]
      )
    : await pool.query<{ id: string; name: string; region: string }>(
        `select id, name, region from zones order by slope_mean desc limit 1`
      );

  if (zRes.rows.length === 0) {
    throw new Error('Zone not found for test alert');
  }
  const zone = zRes.rows[0];

  const snapRes = await pool.query<{ id: number }>(
    `insert into risk_snapshots (
      zone_id, ts, ml_prob, rule_score, risk_score, level, factors, is_replay
    ) values ($1, now(), 0.94, 0.91, 0.93, 'red', $2::jsonb, false)
    returning id`,
    [
      zone.id,
      JSON.stringify({
        rain_3h: 0.34,
        rain_24h: 0.28,
        slope_mean: 0.21,
        soil_moisture: 0.17,
      }),
    ]
  );

  const input: ScoredSnapshotInput = {
    snapshotId: snapRes.rows[0].id,
    zoneId: zone.id,
    zoneName: zone.name,
    region: zone.region,
    level: 'red',
    riskScore: 0.93,
    rain3h: 64.5,
    forecast24h: 88.0,
  };

  const result = await sendAlertForSnapshot(input, true);

  return {
    zone,
    alertId: result.alertId!,
    recipients: result.recipients,
    telegramConfigured: isTelegramConfigured(),
    message: buildAlertMessage(input),
  };
}

/**
 * Optional Telegram bot long-poller for `/start <zone>` subscriptions.
 * Runs only when TELEGRAM_BOT_TOKEN is configured with a real BotFather token.
 */
export function startTelegramBotPoller(log: { info: (msg: string) => void; error: (err: unknown, msg: string) => void }): void {
  if (!isTelegramConfigured()) {
    log.info('Telegram bot poller skipped (TELEGRAM_BOT_TOKEN not set)');
    return;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  let offset = 0;

  const poll = async () => {
    try {
      const resp = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?timeout=20&offset=${offset}`
      );
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok: boolean;
        result?: Array<{
          update_id: number;
          message?: { chat: { id: number }; text?: string };
        }>;
      };
      if (!data.ok || !data.result) return;

      for (const upd of data.result) {
        offset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg?.text) continue;
        const chatId = String(msg.chat.id);
        const text = msg.text.trim();

        if (text.startsWith('/start')) {
          const zoneQuery = text.replace(/^\/start\s*/i, '').trim();
          if (!zoneQuery) {
            await sendTelegramMessage(
              chatId,
              `Pravah Early Warning Bot.\nSend <code>/start CHA-R05C05</code> (or any zone code) to subscribe, or paste your Chat ID <code>${chatId}</code> on the Pravah dashboard.`
            );
            continue;
          }

          const zRes = await pool.query<{ id: string; name: string; region: string }>(
            `select id, name, region from zones where name ilike $1 or region ilike $1 limit 1`,
            [`%${zoneQuery}%`]
          );

          if (zRes.rows.length === 0) {
            await sendTelegramMessage(
              chatId,
              `Zone "${zoneQuery}" not found. Try a code like CHA-R05C05, RUD-R02C03, or UTT-R07C00.`
            );
            continue;
          }

          const z = zRes.rows[0];
          await pool.query(
            `insert into subscribers (zone_id, channel, contact, active)
             values ($1, 'telegram', $2, true)
             on conflict (zone_id, channel, contact) do update set active = true`,
            [z.id, chatId]
          );

          await sendTelegramMessage(
            chatId,
            `Subscribed to <b>${z.name}</b> (${z.region}). You will receive immediate alerts if risk reaches Orange or Red.`
          );
        }
      }
    } catch (err) {
      log.error(err, 'Telegram poll error');
    } finally {
      setTimeout(poll, 2000);
    }
  };

  log.info('Telegram bot long-poller started');
  poll();
}
