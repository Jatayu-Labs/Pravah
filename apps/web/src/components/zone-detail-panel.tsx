'use client';

import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bell, CheckCircle2, CloudRain, Compass, Layers, Send } from 'lucide-react';
import { RISK_COLORS, type ZoneDetailResponse } from '@/lib/types';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { BorderBeam } from '@/components/ui/border-beam';
import { cn } from '@/lib/utils';

interface ZoneDetailPanelProps {
  detail: ZoneDetailResponse | null;
  loading: boolean;
}

const FACTOR_LABELS: Record<string, string> = {
  rain_3h: '3h Rain Intensity',
  rain_1h: '1h Cloudburst Spike',
  rain_24h: '24h Accumulation',
  forecast_24h: '24h Forecast Rain',
  slope_mean: 'Mean Valley Slope',
  soil_moisture: 'Soil Saturation',
  relief: 'Basin Relief',
};

export function ZoneDetailPanel({ detail, loading }: ZoneDetailPanelProps) {
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [subError, setSubError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-6 h-full min-h-[500px] flex flex-col justify-center items-center text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#cc785c] border-t-transparent" />
        <p className="mt-3 text-sm text-[#6c6a64]">Loading watershed telemetry...</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-8 h-full min-h-[500px] flex flex-col justify-center items-center text-center">
        <Compass className="h-10 w-10 text-[#cc785c]" />
        <h3 className="mt-4 font-serif text-2xl font-normal tracking-tight text-[#141413]">
          Select a Watershed Cell
        </h3>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#6c6a64]">
          Click any 5 km grid cell on the 3D terrain map to inspect rainfall accumulations, slope susceptibility, and alert channels.
        </p>
      </div>
    );
  }

  const { zone, latest_risk, latest_weather, weather_history } = detail;
  const level = latest_risk?.level ?? 'green';
  const score = latest_risk?.risk_score ?? 0;
  const colors = RISK_COLORS[level];
  const factors = latest_risk?.factors ?? {};
  const sortedFactors = Object.entries(factors)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const chartData = weather_history.map((pt) => ({
    time: new Date(pt.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    rain_3h: Number(pt.rain_3h ?? 0),
    rain_24h: Number(pt.rain_24h ?? 0),
    forecast_24h: Number(pt.forecast_24h ?? 0),
  }));

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact.trim()) return;
    setSubmitting(true);
    setSubStatus(null);
    setSubError(null);
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zone_id: zone.id,
          channel: 'telegram',
          contact: contact.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to subscribe');
      }
      setSubStatus(`Subscribed ${contact.trim()} to ${zone.name}`);
      setContact('');
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Subscription failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-5 sm:p-6 flex flex-col gap-5">
      {(level === 'orange' || level === 'red') && (
        <BorderBeam
          size={220}
          duration={10}
          colorFrom={level === 'red' ? '#c64545' : '#cc785c'}
          colorTo="#e8a55a"
        />
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#e6dfd8] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs uppercase tracking-wider text-[#6c6a64]">
              {zone.region} Belt
            </span>
            <span className="text-[#8e8b82]">&bull;</span>
            <span className="font-mono text-xs text-[#6c6a64]">
              {zone.lat.toFixed(3)}&deg;N, {zone.lon.toFixed(3)}&deg;E
            </span>
          </div>
          <h2 className="mt-1 font-serif text-3xl font-normal tracking-tight text-[#141413]">
            {zone.name}
          </h2>
        </div>

        <div className="text-right">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide',
              colors.badgeBg,
              colors.badgeText
            )}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: colors.fill }}
            />
            {level} &middot; {colors.label}
          </span>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-[#141413]">
            <AnimatedNumber value={score.toFixed(2)} />
            <span className="text-xs font-normal text-[#6c6a64]"> / 1.00</span>
          </div>
          {latest_risk && (
            <div className="mt-0.5 font-mono text-[10px] text-[#6c6a64]">
              {latest_risk.ml_prob !== null && latest_risk.ml_prob !== undefined
                ? `ML ${(latest_risk.ml_prob * 100).toFixed(0)}% · Rule ${(latest_risk.rule_score * 100).toFixed(0)}%`
                : `Rule ${(latest_risk.rule_score * 100).toFixed(0)}%`}
            </div>
          )}
        </div>
      </div>

      {/* Terrain & Weather Telemetry Grid (Dark Surface Chrome) */}
      <div className="rounded-xl bg-[#181715] p-4 text-[#faf9f5]">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-[1.3px] text-[#a09d96] mb-3">
          <span className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[#cc785c]" />
            Terrain &amp; Live Hydromet
          </span>
          <span className="font-mono text-[10px]">
            {latest_weather?.ts
              ? new Date(latest_weather.ts).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'No snapshot'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 font-mono text-xs">
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Elev Mean</div>
            <div className="mt-0.5 text-sm font-semibold">
              {Math.round(zone.elevation_mean)} m
            </div>
          </div>
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Slope Mean</div>
            <div className="mt-0.5 text-sm font-semibold">
              {zone.slope_mean.toFixed(1)}&deg;
            </div>
          </div>
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Relief</div>
            <div className="mt-0.5 text-sm font-semibold">
              {Math.round(zone.relief)} m
            </div>
          </div>
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Rain 3h / 24h</div>
            <div className="mt-0.5 text-sm font-semibold text-[#5db8a6]">
              {(latest_weather?.rain_3h ?? 0).toFixed(1)} /{' '}
              {(latest_weather?.rain_24h ?? 0).toFixed(1)} mm
            </div>
          </div>
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Forecast 24h</div>
            <div className="mt-0.5 text-sm font-semibold text-[#e8a55a]">
              {(latest_weather?.forecast_24h ?? 0).toFixed(1)} mm
            </div>
          </div>
          <div className="rounded-lg bg-[#252320] p-2.5">
            <div className="text-[10px] text-[#a09d96]">Soil Moist</div>
            <div className="mt-0.5 text-sm font-semibold">
              {((latest_weather?.soil_moisture ?? 0) * 100).toFixed(0)}%
            </div>
          </div>
        </div>
      </div>

      {/* Contributing Factors */}
      <div>
        <div className="text-xs font-medium uppercase tracking-[1.3px] text-[#6c6a64] mb-2.5">
          Risk Factor Attribution
        </div>
        {sortedFactors.length === 0 ? (
          <p className="text-xs text-[#6c6a64]">
            No active hydrological drivers detected yet.
          </p>
        ) : (
          <div className="space-y-2">
            {sortedFactors.map(([key, weight]) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#252523] font-medium">
                    {FACTOR_LABELS[key] ?? key}
                  </span>
                  <span className="font-mono text-[#6c6a64]">
                    {(Number(weight) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e6dfd8]">
                  <div
                    className="h-full rounded-full bg-[#cc785c] transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.round(Number(weight) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recharts 24-72h Rainfall & Forecast Trend */}
      <div>
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-[1.3px] text-[#6c6a64] mb-2">
          <span className="flex items-center gap-1.5">
            <CloudRain className="h-3.5 w-3.5 text-[#cc785c]" />
            Rainfall &amp; 24h Forecast Trend (mm)
          </span>
        </div>
        <div className="h-40 w-full rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-2">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="rainGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5db8a6" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#5db8a6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fcstGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#cc785c" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#cc785c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6dfd8" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#6c6a64' }} />
                <YAxis tick={{ fontSize: 10, fill: '#6c6a64' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#181715',
                    borderColor: '#252320',
                    borderRadius: '8px',
                    color: '#faf9f5',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="rain_24h"
                  name="24h Rain"
                  stroke="#5db8a6"
                  fillOpacity={1}
                  fill="url(#rainGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="forecast_24h"
                  name="24h Forecast"
                  stroke="#cc785c"
                  fillOpacity={1}
                  fill="url(#fcstGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[#6c6a64]">
              Awaiting time-series snapshots
            </div>
          )}
        </div>
      </div>

      {/* Alert Subscription Form */}
      <form
        onSubmit={handleSubscribe}
        className="rounded-xl border border-[#e6dfd8] bg-[#f5f0e8] p-4 space-y-2.5"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
          <Bell className="h-3.5 w-3.5 text-[#cc785c]" />
          <span>Early Warning Telegram Alert</span>
        </div>
        <p className="text-xs text-[#6c6a64]">
          Get instant notifications when <span className="font-mono font-medium text-[#141413]">{zone.name}</span> crosses Orange or Red threshold.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="Telegram chat ID or @handle"
            className="flex-1 rounded-lg border border-[#e6dfd8] bg-[#faf9f5] px-3 py-2 text-xs text-[#141413] placeholder:text-[#8e8b82] focus:border-[#cc785c] focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting || !contact.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#cc785c] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#a9583e] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? 'Saving...' : 'Subscribe'}</span>
          </button>
        </div>
        {subStatus && (
          <div className="flex items-center gap-1.5 text-xs text-[#2e6f3d]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{subStatus}</span>
          </div>
        )}
        {subError && <div className="text-xs text-[#c64545]">{subError}</div>}
      </form>
    </div>
  );
}
