'use client';

import React, { useState } from 'react';
import { BellRing, CheckCircle2, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { LiquidButton } from '@/components/ui/liquid-button';
import { BorderBeam } from '@/components/ui/border-beam';
import { RISK_COLORS } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface AlertRecord {
  id: number;
  zone_id: string;
  zone_name: string;
  region: string;
  ts: string;
  level: 'orange' | 'red';
  message: string;
  recipients: number;
}

export interface AlertsResponse {
  telegram_configured: boolean;
  active_subscribers: number;
  alerts: AlertRecord[];
}

interface AlertsPanelProps {
  data: AlertsResponse | null;
  selectedZoneId: string | null;
  onRefresh: () => Promise<void>;
  onSelectZone: (zoneId: string) => void;
}

export function AlertsPanel({
  data,
  selectedZoneId,
  onRefresh,
  onSelectZone,
}: AlertsPanelProps) {
  const [testing, setTesting] = useState(false);
  const [testBanner, setTestBanner] = useState<string | null>(null);

  const handleTestAlert = async () => {
    setTesting(true);
    setTestBanner(null);
    try {
      const res = await fetch('/api/internal/alerts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selectedZoneId ? { zone_id: selectedZoneId } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to trigger test alert');
      setTestBanner(
        `Fired RED alert #${json.alertId} for ${json.zone.name} (${json.recipients} Telegram recipients delivered)`
      );
      await onRefresh();
    } catch (err) {
      setTestBanner(err instanceof Error ? err.message : 'Test alert failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left: Dispatch Controls & Telegram Bot Setup */}
      <div className="lg:col-span-5 space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-6 space-y-4">
          <BorderBeam size={180} duration={11} />
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-[1.4px] text-[#cc785c]">
                Early Warning Loop
              </span>
              <h2 className="mt-1 font-serif text-3xl font-normal text-[#141413]">
                Alert Dispatcher
              </h2>
            </div>
            <span
              className={cn(
                'rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase',
                data?.telegram_configured
                  ? 'border-[#5db872]/40 bg-[#5db872]/15 text-[#2e6f3d]'
                  : 'border-[#d4a017]/40 bg-[#d4a017]/15 text-[#876206]'
              )}
            >
              {data?.telegram_configured ? 'Bot Connected' : 'Log-Only Mode'}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#3d3d3a] leading-relaxed">
            Alerts fire automatically only on <strong>upward level transitions</strong> to Orange (&ge; 0.50) or Red (&gt; 0.75), with a 3-hour per-zone cooldown to prevent fatigue.
          </p>

          <div className="grid grid-cols-2 gap-3 font-mono text-xs">
            <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
              <div className="text-[10px] uppercase text-[#6c6a64]">Subscribers</div>
              <div className="mt-1 text-xl font-semibold text-[#141413]">
                {data?.active_subscribers ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-3">
              <div className="text-[10px] uppercase text-[#6c6a64]">Alerts Logged</div>
              <div className="mt-1 text-xl font-semibold text-[#141413]">
                {data?.alerts.length ?? 0}
              </div>
            </div>
          </div>

          <div className="pt-1">
            <LiquidButton
              variant="coral"
              size="default"
              onClick={handleTestAlert}
              disabled={testing}
              className="w-full"
            >
              <BellRing className="h-4 w-4" />
              <span>{testing ? 'Dispatching Red Alert...' : 'Trigger Test Red Alert'}</span>
            </LiquidButton>
          </div>

          {testBanner && (
            <div className="flex items-start gap-2 rounded-xl border border-[#5db872]/40 bg-[#5db872]/10 p-3 text-xs text-[#2e6f3d]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{testBanner}</span>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#181715] p-5 text-[#faf9f5] space-y-3 border border-[#252320]">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <MessageSquare className="h-4 w-4 text-[#cc785c]" />
            <span>Telegram Bot Commands</span>
          </div>
          <p className="text-xs text-[#a09d96] leading-relaxed">
            Set <code className="text-[#e8a55a]">TELEGRAM_BOT_TOKEN</code> in <code className="text-[#e8a55a]">.env</code> from BotFather, then message your bot:
          </p>
          <div className="rounded-xl bg-[#252320] p-3 font-mono text-xs text-[#faf9f5] space-y-1">
            <div>/start CHA-R05C05</div>
            <div className="text-[#a09d96] text-[11px]">
              # Subscribes your Telegram chat_id directly in Supabase
            </div>
          </div>
        </div>
      </div>

      {/* Right: Fired Alerts Log */}
      <div className="lg:col-span-7 rounded-2xl border border-[#e6dfd8] bg-[#efe9de] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-2xl text-[#141413]">Dispatched Alert Log</h3>
            <p className="text-xs text-[#6c6a64]">
              Click any alert to inspect that watershed cell on the map.
            </p>
          </div>
          <Send className="h-4 w-4 text-[#cc785c]" />
        </div>

        {!data || data.alerts.length === 0 ? (
          <div className="rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-8 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-[#8e8b82]" />
            <p className="mt-2 text-sm font-medium text-[#141413]">
              No Orange or Red alerts fired yet
            </p>
            <p className="mt-1 text-xs text-[#6c6a64]">
              Use &ldquo;Trigger Test Red Alert&rdquo; to simulate a threshold breach and test delivery.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[540px] overflow-auto pr-1">
            {data.alerts.map((alert) => {
              const colors = RISK_COLORS[alert.level];
              return (
                <div
                  key={alert.id}
                  onClick={() => onSelectZone(alert.zone_id)}
                  className="cursor-pointer rounded-xl border border-[#e6dfd8] bg-[#faf9f5] p-4 transition-colors hover:border-[#cc785c]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase',
                          colors.badgeBg,
                          colors.badgeText
                        )}
                      >
                        {alert.level}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#141413]">
                        {alert.zone_name}
                      </span>
                      <span className="text-xs text-[#6c6a64]">{alert.region}</span>
                    </div>
                    <div className="font-mono text-[11px] text-[#6c6a64]">
                      {new Date(alert.ts).toLocaleString()} &middot; {alert.recipients} delivered
                    </div>
                  </div>
                  <pre className="mt-2.5 whitespace-pre-wrap rounded-lg bg-[#f5f0e8] p-3 font-mono text-[11px] leading-relaxed text-[#252523]">
                    {alert.message}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
