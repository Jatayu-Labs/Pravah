'use client';

import React from 'react';
import { History, Pause, Play, RotateCcw, X } from 'lucide-react';
import { LiquidButton } from '@/components/ui/liquid-button';
import { BorderBeam } from '@/components/ui/border-beam';
import type { RiskLevel } from '@/lib/types';

export interface ReplayEventItem {
  id: string;
  zone_id: string | null;
  name: string;
  event_date: string;
  event_type: string;
  source: string;
}

export interface ReplayFrameZone {
  zone_id: string;
  risk_score: number;
  rule_score: number;
  ml_prob: number | null;
  level: RiskLevel;
  factors: Record<string, number>;
  rain_3h: number;
  rain_24h: number;
}

export interface ReplayFrame {
  ts: string;
  label: string;
  zones: Record<string, ReplayFrameZone>;
  summary: {
    yellow: number;
    orange: number;
    red: number;
    peak_score: number;
  };
}

interface ReplayBarProps {
  events: ReplayEventItem[];
  selectedEventId: string;
  onSelectEventId: (id: string) => void;
  loadingReplay: boolean;
  onStartReplay: () => void;
  activeReplayEvent: ReplayEventItem | null;
  frames: ReplayFrame[];
  frameIdx: number;
  onFrameChange: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onExitReplay: () => void;
}

export function ReplayBar({
  events,
  selectedEventId,
  onSelectEventId,
  loadingReplay,
  onStartReplay,
  activeReplayEvent,
  frames,
  frameIdx,
  onFrameChange,
  isPlaying,
  onTogglePlay,
  onExitReplay,
}: ReplayBarProps) {
  const currentFrame = frames[frameIdx];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-4 sm:p-5">
      {activeReplayEvent && (
        <BorderBeam size={200} duration={9} colorFrom="#cc785c" colorTo="#c64545" />
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#181715] text-[#cc785c]">
              <History className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-semibold text-[#141413]">
                Historical Event Replay
              </div>
              <div className="text-[11px] text-[#6c6a64]">
                Demo-safe storm simulation (isolated from live risk)
              </div>
            </div>
          </div>

          <select
            value={selectedEventId}
            onChange={(e) => onSelectEventId(e.target.value)}
            disabled={loadingReplay}
            className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] px-3 py-2 text-xs font-medium text-[#141413] focus:border-[#cc785c] focus:outline-none max-w-xs"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} ({ev.event_date})
              </option>
            ))}
          </select>

          <LiquidButton
            variant="coral"
            size="sm"
            onClick={onStartReplay}
            disabled={loadingReplay || !selectedEventId}
          >
            {loadingReplay ? 'Simulating...' : activeReplayEvent ? 'Re-run Replay' : 'Simulate Replay'}
          </LiquidButton>
        </div>

        {activeReplayEvent && currentFrame && (
          <div className="flex flex-1 flex-wrap items-center gap-3 lg:justify-end">
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#181715] text-[#faf9f5] hover:bg-[#cc785c] transition-colors cursor-pointer"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => onFrameChange(0)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#e6dfd8] bg-[#faf9f5] text-[#141413] hover:border-[#cc785c] cursor-pointer"
              title="Restart timeline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <div className="flex flex-1 min-w-[180px] max-w-xs flex-col gap-1">
              <div className="flex items-center justify-between font-mono text-[10px] text-[#3d3d3a]">
                <span>{currentFrame.label} UTC</span>
                <span>
                  Frame {frameIdx + 1}/{frames.length}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={frameIdx}
                onChange={(e) => onFrameChange(Number(e.target.value))}
                className="w-full accent-[#cc785c] cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px]">
              <span className="rounded-md bg-[#d4a017]/20 px-2 py-1 text-[#876206]">
                Y:{currentFrame.summary.yellow}
              </span>
              <span className="rounded-md bg-[#e8a55a]/25 px-2 py-1 text-[#9e4920]">
                O:{currentFrame.summary.orange}
              </span>
              <span className="rounded-md bg-[#c64545]/20 px-2 py-1 text-[#9a2626] font-semibold">
                R:{currentFrame.summary.red}
              </span>
            </div>

            <button
              type="button"
              onClick={onExitReplay}
              className="inline-flex items-center gap-1 rounded-full border border-[#e6dfd8] bg-[#faf9f5] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#c64545] hover:text-[#9a2626] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Live Mode</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
