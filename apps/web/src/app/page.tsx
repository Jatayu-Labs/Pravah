'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Brain, Radio, RefreshCw, ShieldCheck, Waves } from 'lucide-react';
import { SpotlightNavbar } from '@/components/ui/spotlight-navbar';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { BorderBeam } from '@/components/ui/border-beam';
import { LiquidButton } from '@/components/ui/liquid-button';
import { RadialGlowButton } from '@/components/ui/radial-glow-button';
import { MorphText } from '@/components/ui/morph-text';
import { KineticTextLoader } from '@/components/ui/kinetic-text-loader';
import { WaveGridBackground } from '@/components/ui/wave-grid-background';
import { TerrainMap } from '@/components/terrain-map';
import { ZoneDetailPanel } from '@/components/zone-detail-panel';
import { PravahBento, type MlStatusResponse } from '@/components/pravah-bento';
import { AlertsPanel, type AlertsResponse } from '@/components/alerts-panel';
import {
  ReplayBar,
  type ReplayEventItem,
  type ReplayFrame,
} from '@/components/replay-bar';
import { getSupabaseClient } from '@/lib/supabase';
import {
  RISK_COLORS,
  type RiskLevel,
  type ZoneDetailResponse,
  type ZoneFeatureCollection,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { id: 'terrain', label: '3D Terrain' },
  { id: 'matrix', label: 'Zone Matrix' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'system', label: 'AI & Architecture' },
];

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState('terrain');
  const [geojson, setGeojson] = useState<ZoneFeatureCollection | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [zoneDetail, setZoneDetail] = useState<ZoneDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [regionFilter, setRegionFilter] = useState('All');
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);
  const [mlStatus, setMlStatus] = useState<MlStatusResponse | null>(null);
  const [alertsData, setAlertsData] = useState<AlertsResponse | null>(null);
  const [events, setEvents] = useState<ReplayEventItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [loadingReplay, setLoadingReplay] = useState(false);
  const [activeReplayEvent, setActiveReplayEvent] = useState<ReplayEventItem | null>(null);
  const [replayFrames, setReplayFrames] = useState<ReplayFrame[]>([]);
  const [replayFrameIdx, setReplayFrameIdx] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayCenter, setReplayCenter] = useState<[number, number] | null>(null);

  const loadZones = useCallback(async () => {
    try {
      const res = await fetch('/api/zones', { cache: 'no-store' });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data: ZoneFeatureCollection = await res.json();
      setGeojson(data);
      setApiError(null);

      const timestamps = data.features
        .map((f) => f.properties.risk_ts)
        .filter((t): t is string => Boolean(t))
        .sort();
      if (timestamps.length > 0) {
        setLastUpdated(timestamps[timestamps.length - 1]);
      }

      setSelectedZoneId((prev) => {
        if (prev) return prev;
        if (data.features.length === 0) return null;
        const sorted = [...data.features].sort(
          (a, b) => (b.properties.risk_score ?? 0) - (a.properties.risk_score ?? 0)
        );
        return sorted[0].properties.id;
      });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load zones');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  const loadMlStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/ml/status', { cache: 'no-store' });
      if (res.ok) {
        setMlStatus(await res.json());
      }
    } catch {
      // ignore if unreachable
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts', { cache: 'no-store' });
      if (res.ok) {
        setAlertsData(await res.json());
      }
    } catch {
      // ignore if unreachable
    }
  }, []);

  const loadZoneDetail = useCallback(async (zoneId: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/zones/${zoneId}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data: ZoneDetailResponse = await res.json();
      setZoneDetail(data);
    } catch {
      setZoneDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadEvents = useCallback(async () => {
    try {
      const res = await fetch('/api/events', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { events: ReplayEventItem[] };
        setEvents(json.events ?? []);
        if (json.events?.length && !selectedEventId) {
          setSelectedEventId(json.events[0].id);
        }
      }
    } catch {
      // ignore
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadZones();
    loadMlStatus();
    loadAlerts();
    loadEvents();
  }, [loadZones, loadMlStatus, loadAlerts, loadEvents]);

  useEffect(() => {
    if (selectedZoneId) {
      loadZoneDetail(selectedZoneId);
    }
  }, [selectedZoneId, loadZoneDetail]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('risk-snapshots-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'risk_snapshots' },
        () => {
          loadZones();
          if (selectedZoneId) {
            loadZoneDetail(selectedZoneId);
          }
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadZones, loadZoneDetail, selectedZoneId]);

  const handleRunPipeline = async () => {
    setRunningPipeline(true);
    try {
      const res = await fetch('/api/internal/run?skipIngest=true', {
        method: 'POST',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await Promise.all([loadZones(), loadMlStatus(), loadAlerts()]);
      if (selectedZoneId) {
        await loadZoneDetail(selectedZoneId);
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Pipeline run failed');
    } finally {
      setRunningPipeline(false);
    }
  };

  // Auto-advance replay timeline when playing
  useEffect(() => {
    if (!replayPlaying || replayFrames.length === 0) return;
    const timer = setInterval(() => {
      setReplayFrameIdx((prev) => {
        if (prev >= replayFrames.length - 1) {
          setReplayPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 800);
    return () => clearInterval(timer);
  }, [replayPlaying, replayFrames.length]);

  const handleStartReplay = async () => {
    if (!selectedEventId) return;
    setLoadingReplay(true);
    try {
      const res = await fetch('/api/replay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id: selectedEventId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Replay failed');
      setActiveReplayEvent(json.event);
      setReplayFrames(json.frames ?? []);
      setReplayFrameIdx(0);
      setReplayPlaying(true);
      if (json.center) setReplayCenter(json.center);
      if (json.event?.zone_id) {
        setSelectedZoneId(json.event.zone_id);
      }
      setActiveTab('terrain');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Replay failed');
    } finally {
      setLoadingReplay(false);
    }
  };

  const handleExitReplay = () => {
    setReplayPlaying(false);
    setActiveReplayEvent(null);
    setReplayFrames([]);
    setReplayFrameIdx(0);
    setReplayCenter(null);
  };

  const displayGeojson = useMemo<ZoneFeatureCollection | null>(() => {
    if (!geojson) return null;
    if (!activeReplayEvent || replayFrames.length === 0) return geojson;
    const frame = replayFrames[replayFrameIdx];
    if (!frame) return geojson;
    return {
      type: 'FeatureCollection',
      features: geojson.features.map((feat) => {
        const rz = frame.zones[feat.properties.id];
        if (!rz) return feat;
        return {
          ...feat,
          properties: {
            ...feat.properties,
            risk_score: rz.risk_score,
            level: rz.level,
            factors: rz.factors,
            risk_ts: frame.ts,
          },
        };
      }),
    };
  }, [geojson, activeReplayEvent, replayFrames, replayFrameIdx]);

  const displayZoneDetail = useMemo<ZoneDetailResponse | null>(() => {
    if (!zoneDetail) return null;
    if (!activeReplayEvent || replayFrames.length === 0) return zoneDetail;
    const frame = replayFrames[replayFrameIdx];
    const rz = frame?.zones[zoneDetail.zone.id];
    if (!rz) return zoneDetail;
    return {
      ...zoneDetail,
      latest_risk: {
        ts: frame.ts,
        ml_prob: rz.ml_prob,
        rule_score: rz.rule_score,
        risk_score: rz.risk_score,
        level: rz.level,
        factors: rz.factors,
      },
    };
  }, [zoneDetail, activeReplayEvent, replayFrames, replayFrameIdx]);

  const stats = useMemo(() => {
    const features = displayGeojson?.features ?? [];
    const total = features.length;
    let elevated = 0;
    let urgent = 0;
    let peakScore = 0;

    for (const f of features) {
      const lvl = f.properties.level;
      const sc = Number(f.properties.risk_score ?? 0);
      if (sc > peakScore) peakScore = sc;
      if (lvl === 'yellow' || lvl === 'orange' || lvl === 'red') elevated++;
      if (lvl === 'orange' || lvl === 'red') urgent++;
    }

    return { total, elevated, urgent, peakScore };
  }, [displayGeojson]);

  const matrixZones = useMemo(() => {
    const features = displayGeojson?.features ?? [];
    return [...features]
      .filter((f) => {
        if (regionFilter !== 'All' && f.properties.region !== regionFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            f.properties.name.toLowerCase().includes(q) ||
            f.properties.region.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (b.properties.risk_score ?? 0) - (a.properties.risk_score ?? 0));
  }, [displayGeojson, regionFilter, searchQuery]);

  if (initialLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#faf9f5] px-4">
        <KineticTextLoader text="Loading" />
        <p className="mt-4 font-mono text-xs uppercase tracking-[1.5px] text-[#6c6a64]">
          Syncing 144 Uttarakhand watershed cells &amp; XGBoost telemetry
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf9f5] text-[#141413]">
      {/* Top Editorial Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#e6dfd8] bg-[#faf9f5]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181715] text-[#faf9f5]">
              <Waves className="h-5 w-5 text-[#cc785c]" />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-serif text-2xl font-medium tracking-tight text-[#141413]">
                Pravah
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#e6dfd8] bg-[#efe9de] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#6c6a64]">
                Uttarakhand Pilot
              </span>
            </div>
          </div>

          <SpotlightNavbar
            items={NAV_ITEMS}
            activeId={activeTab}
            onSelect={setActiveTab}
          />

          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                'hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
                realtimeLive
                  ? 'border-[#5db872]/40 bg-[#5db872]/10 text-[#2e6f3d]'
                  : 'border-[#e6dfd8] bg-[#efe9de] text-[#6c6a64]'
              )}
            >
              <Radio className={cn('h-3 w-3', realtimeLive && 'animate-pulse')} />
              <span>{realtimeLive ? 'Realtime Live' : 'Live Sync'}</span>
            </div>

            <LiquidButton
              variant="coral"
              size="sm"
              onClick={handleRunPipeline}
              disabled={runningPipeline}
            >
              {runningPipeline ? 'Scoring...' : 'Run Pipeline'}
            </LiquidButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Hero Band with WaveGridBackground + MorphText + Liquid/RadialGlow Buttons */}
        <section className="relative overflow-hidden rounded-3xl border border-[#e6dfd8] bg-[#efe9de]">
          <div className="absolute inset-0 opacity-30 pointer-events-auto">
            <WaveGridBackground
              gridSize={24}
              colorBase="#efe9de"
              colorHigh="#cc785c"
              waveAmplitude={0.42}
              waveSpeed={4.8}
              vignette={false}
            />
          </div>

          <div className="relative z-10 flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between bg-gradient-to-r from-[#faf9f5]/92 via-[#faf9f5]/78 to-transparent">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[1.6px] text-[#cc785c]">
                Chamoli &middot; Rudraprayag &middot; Uttarkashi Belt
              </p>
              <div className="mt-2">
                <MorphText
                  words={['WATERSHED', 'CLOUDBURST', 'EARLY WARNING']}
                  interval={2800}
                  fontSize="clamp(2.1rem, 4.2vw, 3.4rem)"
                />
              </div>
              <p className="mt-2 text-sm sm:text-base text-[#3d3d3a] leading-relaxed">
                Watershed-scale flash flood intelligence combining Open-Meteo precipitation, soil saturation, Himalayan slope relief, and XGBoost probability across {stats.total || 144} cells.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <LiquidButton
                variant="default"
                size="default"
                onClick={() => setActiveTab('terrain')}
              >
                Explore 3D Terrain
              </LiquidButton>
              <RadialGlowButton onClick={() => setActiveTab('system')}>
                <Brain className="h-3.5 w-3.5 text-[#e8a55a]" />
                <span>Inspect XGBoost AI</span>
              </RadialGlowButton>
            </div>
          </div>
        </section>

        {apiError && (
          <div className="rounded-xl border border-[#c64545]/40 bg-[#c64545]/10 px-4 py-2.5 text-xs text-[#9a2626]">
            API status: {apiError}
          </div>
        )}

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs text-[#6c6a64]">
              <span>Monitored Zones</span>
              <Activity className="h-4 w-4 text-[#cc785c]" />
            </div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-[#141413]">
              <AnimatedNumber value={stats.total} />
            </div>
            <div className="mt-1 text-[11px] text-[#6c6a64]">~5 km Himalayan grid</div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-4 sm:p-5">
            {stats.urgent > 0 && <BorderBeam size={140} duration={9} />}
            <div className="flex items-center justify-between text-xs text-[#6c6a64]">
              <span>Watch / Alert Zones</span>
              <AlertTriangle className="h-4 w-4 text-[#d4a017]" />
            </div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-[#141413]">
              <AnimatedNumber value={stats.elevated} />
              <span className="ml-2 text-xs font-normal text-[#9a2626]">
                ({stats.urgent} urgent)
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#6c6a64]">Score &ge; 0.30 threshold</div>
          </div>

          <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs text-[#6c6a64]">
              <span>Peak Risk Index</span>
              <ShieldCheck className="h-4 w-4 text-[#5db872]" />
            </div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-[#141413]">
              <AnimatedNumber value={stats.peakScore.toFixed(2)} />
            </div>
            <div className="mt-1 text-[11px] text-[#6c6a64]">
              {mlStatus?.reachable ? 'Hybrid XGBoost + Rules' : 'Rules v1 fallback'}
            </div>
          </div>

          <div className="rounded-2xl border border-[#e6dfd8] bg-[#181715] p-4 sm:p-5 text-[#faf9f5]">
            <div className="flex items-center justify-between text-xs text-[#a09d96]">
              <span>Last Pipeline Sync</span>
              <RefreshCw
                className={cn('h-4 w-4 text-[#cc785c]', runningPipeline && 'animate-spin')}
              />
            </div>
            <div className="mt-2 font-mono text-lg sm:text-xl font-semibold">
              {lastUpdated
                ? new Date(lastUpdated).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '--:--'}
            </div>
            <div className="mt-1 text-[11px] text-[#a09d96]">
              {lastUpdated ? new Date(lastUpdated).toLocaleDateString() : 'Awaiting run'}
            </div>
          </div>
        </section>

        {/* Historical Replay Bar */}
        {events.length > 0 && (
          <ReplayBar
            events={events}
            selectedEventId={selectedEventId}
            onSelectEventId={setSelectedEventId}
            loadingReplay={loadingReplay}
            onStartReplay={handleStartReplay}
            activeReplayEvent={activeReplayEvent}
            frames={replayFrames}
            frameIdx={replayFrameIdx}
            onFrameChange={(idx) => {
              setReplayPlaying(false);
              setReplayFrameIdx(idx);
            }}
            isPlaying={replayPlaying}
            onTogglePlay={() => setReplayPlaying((p) => !p)}
            onExitReplay={handleExitReplay}
          />
        )}

        {/* Tab 1: 3D Terrain Map + Zone Detail Inspector */}
        {activeTab === 'terrain' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7">
              <TerrainMap
                geojson={displayGeojson}
                selectedZoneId={selectedZoneId}
                onSelectZone={(id) => setSelectedZoneId(id)}
                regionFilter={regionFilter}
                onRegionFilterChange={setRegionFilter}
                flyToCenter={replayCenter}
              />
            </div>
            <div className="lg:col-span-5">
              <ZoneDetailPanel detail={displayZoneDetail} loading={detailLoading} />
            </div>
          </section>
        )}

        {/* Tab 2: Zone Risk Matrix */}
        {activeTab === 'matrix' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-serif text-2xl text-[#141413]">
                    Sub-Watershed Risk Matrix
                  </h2>
                  <p className="text-xs text-[#6c6a64]">
                    Click any cell to inspect rainfall &amp; subscribe to Telegram alerts.
                  </p>
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by zone or district..."
                  className="rounded-lg border border-[#e6dfd8] bg-[#faf9f5] px-3 py-1.5 text-xs text-[#141413] placeholder:text-[#8e8b82] focus:border-[#cc785c] focus:outline-none"
                />
              </div>

              <div className="max-h-[540px] overflow-auto rounded-xl border border-[#e6dfd8] bg-[#faf9f5]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#f5f0e8] border-b border-[#e6dfd8] text-[11px] uppercase tracking-wider text-[#6c6a64]">
                    <tr>
                      <th className="px-3.5 py-2.5">Zone</th>
                      <th className="px-3.5 py-2.5">District</th>
                      <th className="px-3.5 py-2.5">Elev</th>
                      <th className="px-3.5 py-2.5">Slope</th>
                      <th className="px-3.5 py-2.5">Score</th>
                      <th className="px-3.5 py-2.5">Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ebe6df]">
                    {matrixZones.map((feat) => {
                      const p = feat.properties;
                      const colors = RISK_COLORS[p.level as RiskLevel] ?? RISK_COLORS.green;
                      const isSel = p.id === selectedZoneId;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedZoneId(p.id)}
                          className={cn(
                            'cursor-pointer transition-colors hover:bg-[#efe9de]/70',
                            isSel && 'bg-[#cc785c]/10'
                          )}
                        >
                          <td className="px-3.5 py-2.5 font-mono font-medium text-[#141413]">
                            {p.name}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#3d3d3a]">{p.region}</td>
                          <td className="px-3.5 py-2.5 font-mono text-[#6c6a64]">
                            {Math.round(p.elevation_mean)}m
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[#6c6a64]">
                            {p.slope_mean.toFixed(1)}&deg;
                          </td>
                          <td className="px-3.5 py-2.5 font-mono font-semibold">
                            {Number(p.risk_score ?? 0).toFixed(2)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase',
                                colors.badgeBg,
                                colors.badgeText
                              )}
                            >
                              {p.level}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5">
              <ZoneDetailPanel detail={displayZoneDetail} loading={detailLoading} />
            </div>
          </section>
        )}

        {/* Tab 3: Alerts Loop */}
        {activeTab === 'alerts' && (
          <AlertsPanel
            data={alertsData}
            selectedZoneId={selectedZoneId}
            onRefresh={async () => {
              await Promise.all([loadZones(), loadAlerts()]);
              if (selectedZoneId) await loadZoneDetail(selectedZoneId);
            }}
            onSelectZone={(id) => {
              setSelectedZoneId(id);
              setActiveTab('terrain');
            }}
          />
        )}

        {/* Tab 4: AI & Architecture Bento */}
        {activeTab === 'system' && <PravahBento mlStatus={mlStatus} />}
      </main>
    </div>
  );
}
