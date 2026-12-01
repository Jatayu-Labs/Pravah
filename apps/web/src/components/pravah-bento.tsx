'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Bell,
  Brain,
  CloudRain,
  Cpu,
  Database,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface MlStatusResponse {
  enabled: boolean;
  reachable: boolean;
  model_loaded?: boolean;
  metrics?: {
    model: string;
    rows_total: number;
    positives: number;
    negatives: number;
    split: string;
    holdout_rows: number;
    precision: number;
    recall: number;
    f1: number;
    accuracy: number;
    roc_auc: number | null;
    feature_importances: Record<string, number>;
    disclaimer?: string;
  };
}

const PIPELINE_STEPS = ['ingest', 'features', 'xgboost', 'rules', 'realtime', 'alert'] as const;

export function PravahBento({ mlStatus }: { mlStatus: MlStatusResponse | null }) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setStepIdx((p) => (p + 1) % PIPELINE_STEPS.length);
    }, 1400);
    return () => clearInterval(id);
  }, []);

  const activeStep = PIPELINE_STEPS[stepIdx];
  const metrics = mlStatus?.metrics;
  const topImportances = metrics
    ? Object.entries(metrics.feature_importances).slice(0, 6)
    : [];

  return (
    <div className="space-y-6">
      {/* Row 1: Agent-Bento-Grid Pipeline Graph + Why-Us-Bento Stacked Architecture Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1 (2 cols): Live Hybrid Pipeline Node Graph */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-2 rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-[1.4px] text-[#cc785c]">
                Hybrid Prediction Graph
              </span>
              <h3 className="mt-1 font-serif text-2xl sm:text-3xl font-normal text-[#141413]">
                0.6 &times; XGBoost + 0.4 &times; Hydrological Rules
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[#6c6a64]">
                Every 30-minute run fetches Open-Meteo precipitation, scores each cell via the FastAPI XGBoost sidecar, blends with physical intensity-duration rules, and streams to Supabase Realtime.
              </p>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px]',
                mlStatus?.reachable
                  ? 'border-[#5db872]/40 bg-[#5db872]/15 text-[#2e6f3d]'
                  : 'border-[#d4a017]/40 bg-[#d4a017]/15 text-[#876206]'
              )}
            >
              <Cpu className="h-3.5 w-3.5" />
              {mlStatus?.reachable ? 'ML Sidecar Online' : 'Rules Fallback Mode'}
            </span>
          </div>

          {/* Animated Pipeline Graph */}
          <div className="relative rounded-xl border border-[#252320] bg-[#181715] p-5 text-[#faf9f5] overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 relative z-10">
              {[
                {
                  id: 'ingest',
                  title: 'OPEN-METEO',
                  sub: 'Rain + Soil 0-7cm',
                  Icon: CloudRain,
                  active: activeStep === 'ingest',
                },
                {
                  id: 'features',
                  title: 'FEATURES',
                  sub: '14 Terrain + Rain',
                  Icon: Layers,
                  active: activeStep === 'features',
                },
                {
                  id: 'xgboost',
                  title: 'XGBOOST + RULES',
                  sub: '0.6 ML + 0.4 Rule',
                  Icon: Brain,
                  active: activeStep === 'xgboost' || activeStep === 'rules',
                },
                {
                  id: 'realtime',
                  title: 'POSTGIS + ALERT',
                  sub: 'Realtime & Telegram',
                  Icon: activeStep === 'alert' ? Bell : Database,
                  active: activeStep === 'realtime' || activeStep === 'alert',
                },
              ].map((node) => (
                <div
                  key={node.id}
                  className={cn(
                    'rounded-xl border p-3.5 transition-all duration-300',
                    node.active
                      ? 'border-[#cc785c] bg-[#cc785c]/15 shadow-[0_0_24px_-6px_rgba(204,120,92,0.5)]'
                      : 'border-white/10 bg-[#252320]/80'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <node.Icon
                      className={cn(
                        'h-4 w-4 transition-colors',
                        node.active ? 'text-[#cc785c]' : 'text-[#a09d96]'
                      )}
                    />
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        node.active ? 'bg-[#cc785c] animate-ping' : 'bg-white/20'
                      )}
                    />
                  </div>
                  <div className="mt-2.5 font-mono text-[11px] font-semibold tracking-wider text-white">
                    {node.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#a09d96]">{node.sub}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 font-mono text-[11px] text-[#a09d96]">
              <span>
                Active stage:{' '}
                <span className="text-[#e8a55a] uppercase">{activeStep}</span>
              </span>
              <span>Fallback flag: USE_ML={String(mlStatus?.enabled ?? false)}</span>
            </div>
          </div>
        </motion.div>

        {/* Card 2 (1 col): Why-Us-Bento Stacked Cards */}
        <motion.div
          initial="initial"
          whileHover="hover"
          className="rounded-2xl bg-[#181715] p-6 text-[#faf9f5] relative overflow-hidden group flex flex-col justify-between min-h-[300px] border border-[#252320]"
        >
          <div className="relative z-10 flex justify-center py-3">
            <div className="relative w-48 aspect-[4/3] transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:scale-105">
              <div className="absolute inset-0 rounded-xl bg-[#252320] border border-white/10 -rotate-9 -translate-x-2.5 translate-y-2.5 transition-transform duration-300 group-hover:-rotate-15 group-hover:-translate-x-4" />
              <div className="absolute inset-0 rounded-xl bg-[#3d3d3a] border border-white/10 -rotate-4 -translate-x-1 translate-y-1 transition-transform duration-300 group-hover:-rotate-6" />
              <div className="absolute inset-0 rounded-xl bg-[#faf9f5] p-3.5 text-[#141413] flex flex-col justify-between shadow-xl">
                <div className="flex gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#cc785c]" />
                  <span className="h-2 w-2 rounded-full bg-[#e8a55a]" />
                  <span className="h-2 w-2 rounded-full bg-[#5db872]" />
                </div>
                <div className="font-mono text-sm font-bold leading-tight">
                  Terrain.
                  <br />
                  Rainfall.
                  <br />
                  Lead Time.
                </div>
                <div className="font-mono text-[9px] uppercase tracking-wider text-[#6c6a64]">
                  &gt; 144 CELLS LIVE <span className="animate-pulse">_</span>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-3">
            <h3 className="font-serif text-2xl font-normal text-white overflow-hidden relative">
              <span className="inline-block transition-transform duration-300 group-hover:-translate-y-full">
                Why Hybrid Beats ML-Only
              </span>
              <span className="absolute inset-0 text-[#cc785c] translate-y-full transition-transform duration-300 group-hover:translate-y-0">
                Built for Rare Extremes
              </span>
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#a09d96]">
              Cloudburst datasets are small and imbalanced. Blending XGBoost probability with physical intensity-duration thresholds ensures safe early warnings even for unseen extremes.
            </p>
          </div>
        </motion.div>
      </div>

      {/* Row 2: Live XGBoost Metrics & Feature Importances */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-2xl text-[#141413]">
              XGBoost Validation &amp; Dataset
            </h3>
            <span className="rounded-full bg-[#181715] px-2.5 py-0.5 font-mono text-[10px] text-[#faf9f5]">
              {metrics?.split ?? 'time_aware_75_25'}
            </span>
          </div>

          {metrics ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
                <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
                  <div className="text-[10px] text-[#6c6a64] uppercase">Events</div>
                  <div className="mt-1 text-lg font-semibold text-[#141413]">
                    {metrics.positives}
                  </div>
                  <div className="text-[10px] text-[#6c6a64]">
                    / {metrics.rows_total} windows
                  </div>
                </div>
                <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
                  <div className="text-[10px] text-[#6c6a64] uppercase">Precision</div>
                  <div className="mt-1 text-lg font-semibold text-[#2e6f3d]">
                    {(metrics.precision * 100).toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-[#6c6a64]">Holdout n={metrics.holdout_rows}</div>
                </div>
                <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
                  <div className="text-[10px] text-[#6c6a64] uppercase">Recall</div>
                  <div className="mt-1 text-lg font-semibold text-[#cc785c]">
                    {(metrics.recall * 100).toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-[#6c6a64]">Event capture</div>
                </div>
                <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
                  <div className="text-[10px] text-[#6c6a64] uppercase">ROC-AUC</div>
                  <div className="mt-1 text-lg font-semibold text-[#141413]">
                    {metrics.roc_auc?.toFixed(2) ?? 'N/A'}
                  </div>
                  <div className="text-[10px] text-[#6c6a64]">F1 {metrics.f1.toFixed(2)}</div>
                </div>
              </div>
              {metrics.disclaimer && (
                <p className="rounded-xl border border-[#e6dfd8] bg-[#f5f0e8] px-3.5 py-2.5 text-xs text-[#6c6a64]">
                  <ShieldAlert className="mr-1.5 inline h-3.5 w-3.5 text-[#cc785c]" />
                  {metrics.disclaimer}
                </p>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-4 text-xs text-[#6c6a64]">
              Start the ML sidecar (<code className="font-mono">npm run dev:ml</code>) to inspect live XGBoost holdout metrics.
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-2xl text-[#141413]">
              Learned Feature Importances
            </h3>
            <Activity className="h-4 w-4 text-[#cc785c]" />
          </div>

          {topImportances.length > 0 ? (
            <div className="space-y-2.5">
              {topImportances.map(([feat, imp]) => (
                <div key={feat} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-[#141413]">{feat}</span>
                    <span className="font-mono text-[#6c6a64]">
                      {(imp * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#faf9f5]">
                    <div
                      className="h-full rounded-full bg-[#cc785c]"
                      style={{ width: `${Math.min(100, Math.round(imp * 250))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6c6a64]">
              Feature importances load automatically once the FastAPI ML service is online.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
