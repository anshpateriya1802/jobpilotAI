"use client";
import { useMemo } from "react";
import { useApplications } from "@/hooks/useApplications";
import type { Application, ApplicationStatus } from "@/types";

const STATUS_ORDER: ApplicationStatus[] = ["saved", "applying", "applied", "screening", "interview", "offer", "rejected", "withdrawn"];
const FUNNEL_STAGES: ApplicationStatus[] = ["applied", "screening", "interview", "offer"];

const STATUS_COLORS: Record<ApplicationStatus, { bar: string; text: string; bg: string }> = {
  saved:      { bar: "bg-white/20",    text: "text-white/40",    bg: "bg-white/5" },
  applying:   { bar: "bg-blue-400",    text: "text-blue-400",    bg: "bg-blue-500/10" },
  applied:    { bar: "bg-indigo-400",  text: "text-indigo-400",  bg: "bg-indigo-500/10" },
  screening:  { bar: "bg-amber-400",   text: "text-amber-400",   bg: "bg-amber-500/10" },
  interview:  { bar: "bg-orange-400",  text: "text-orange-400",  bg: "bg-orange-500/10" },
  offer:      { bar: "bg-emerald-400", text: "text-emerald-400", bg: "bg-emerald-500/10" },
  rejected:   { bar: "bg-red-400",     text: "text-red-400",     bg: "bg-red-500/10" },
  withdrawn:  { bar: "bg-white/15",    text: "text-white/25",    bg: "bg-white/5" },
};

function MiniBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="h-1.5 bg-white/[0.04] rounded-full overflow-hidden flex-1">
      <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function FunnelChart({ apps }: { apps: Application[] }) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of apps) map[a.status] = (map[a.status] || 0) + 1;
    return map;
  }, [apps]);

  const max = Math.max(...FUNNEL_STAGES.map((s) => counts[s] ?? 0), 1);

  return (
    <div className="space-y-3">
      {FUNNEL_STAGES.map((stage, i) => {
        const count = counts[stage] ?? 0;
        const prev = i > 0 ? (counts[FUNNEL_STAGES[i - 1]] ?? 0) : null;
        const rate = prev && prev > 0 ? Math.round((count / prev) * 100) : null;
        const cfg = STATUS_COLORS[stage];
        return (
          <div key={stage} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`capitalize font-medium ${cfg.text}`}>{stage}</span>
              <div className="flex items-center gap-2 text-white/30">
                {rate !== null && <span className="text-[10px]">{rate}% from prev</span>}
                <span className="tabular-nums font-semibold text-white/60">{count}</span>
              </div>
            </div>
            <MiniBar value={count} max={max} color={cfg.bar} />
          </div>
        );
      })}
    </div>
  );
}

function WeeklyChart({ apps }: { apps: Application[] }) {
  const weeks = useMemo(() => {
    const now = new Date();
    const buckets: Record<string, number> = {};
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i * 7);
      const key = `${d.getFullYear()}-W${Math.ceil(d.getDate() / 7)}`;
      buckets[key] = 0;
    }
    for (const a of apps) {
      const d = new Date(a.created_at);
      const key = `${d.getFullYear()}-W${Math.ceil(d.getDate() / 7)}`;
      if (key in buckets) buckets[key]++;
    }
    return Object.entries(buckets);
  }, [apps]);

  const max = Math.max(...weeks.map(([, v]) => v), 1);

  return (
    <div className="flex items-end gap-1 h-20">
      {weeks.map(([key, count], i) => {
        const h = Math.max((count / max) * 100, count > 0 ? 8 : 2);
        return (
          <div key={key} className="flex-1 flex flex-col items-center gap-1" title={`${key}: ${count} apps`}>
            <div
              className="w-full rounded-t-sm transition-all duration-500 bg-gradient-to-t from-violet-600 to-violet-400/70"
              style={{ height: `${h}%`, opacity: count === 0 ? 0.15 : 1, transitionDelay: `${i * 30}ms` }}
            />
          </div>
        );
      })}
    </div>
  );
}

function TopCompanies({ apps }: { apps: Application[] }) {
  const top = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of apps) {
      const co = a.job?.company;
      if (co) map[co] = (map[co] || 0) + 1;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [apps]);

  const maxVal = top[0]?.[1] ?? 1;

  if (top.length === 0) return <p className="text-xs text-white/20 py-4 text-center">No data yet</p>;

  return (
    <div className="space-y-2.5">
      {top.map(([company, count]) => (
        <div key={company} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white/60 truncate font-medium">{company}</span>
            <span className="text-white/30 tabular-nums shrink-0 ml-2">{count}</span>
          </div>
          <MiniBar value={count} max={maxVal} color="bg-violet-400" />
        </div>
      ))}
    </div>
  );
}

function MatchScoreDist({ apps }: { apps: Application[] }) {
  const buckets = useMemo(() => {
    const bins = [0, 0, 0, 0, 0];
    for (const a of apps) {
      if (a.match_score == null) continue;
      const idx = Math.min(Math.floor(a.match_score * 5), 4);
      bins[idx]++;
    }
    return bins;
  }, [apps]);

  const labels = ["0–20%", "20–40%", "40–60%", "60–80%", "80–100%"];
  const colors = ["bg-red-400", "bg-red-300", "bg-amber-400", "bg-green-400", "bg-emerald-400"];
  const max = Math.max(...buckets, 1);
  const scored = buckets.reduce((a, b) => a + b, 0);

  if (scored === 0) return <p className="text-xs text-white/20 py-4 text-center">Score jobs to see distribution</p>;

  return (
    <div className="space-y-2">
      {labels.map((label, i) => (
        <div key={label} className="flex items-center gap-2 text-xs">
          <span className="w-14 text-white/30 shrink-0">{label}</span>
          <div className="flex-1 h-4 bg-white/[0.03] rounded overflow-hidden">
            <div
              className={`h-full rounded ${colors[i]} transition-all duration-700`}
              style={{ width: `${(buckets[i] / max) * 100}%`, transitionDelay: `${i * 80}ms` }}
            />
          </div>
          <span className="w-4 text-white/40 text-right tabular-nums">{buckets[i]}</span>
        </div>
      ))}
    </div>
  );
}

export default function AnalyticsPage() {
  const { data } = useApplications();
  const apps: Application[] = data?.items ?? [];

  const stats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of apps) counts[a.status] = (counts[a.status] || 0) + 1;
    const total = apps.length;
    const active = (counts.applied ?? 0) + (counts.screening ?? 0) + (counts.interview ?? 0);
    const responseRate = (counts.applied ?? 0) > 0
      ? Math.round(((counts.screening ?? 0) + (counts.interview ?? 0) + (counts.offer ?? 0)) / total * 100)
      : null;
    const scored = apps.filter((a) => a.match_score != null);
    const avgScore = scored.length > 0
      ? Math.round(scored.reduce((s, a) => s + (a.match_score ?? 0), 0) / scored.length * 100)
      : null;
    return { total, active, counts, responseRate, avgScore, scored: scored.length };
  }, [apps]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Analytics</h2>
        <p className="text-white/30 text-sm mt-1">Your job search insights</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total applications", value: stats.total, sub: "all time", color: "from-violet-500/20 to-violet-500/5", glow: "bg-violet-500" },
          { label: "Active pipeline", value: stats.active, sub: "applied + screening + interview", color: "from-indigo-500/20 to-indigo-500/5", glow: "bg-indigo-500" },
          { label: "Response rate", value: stats.responseRate !== null ? `${stats.responseRate}%` : "—", sub: `${stats.counts.screening ?? 0} screening, ${stats.counts.interview ?? 0} interviews`, color: "from-amber-500/20 to-amber-500/5", glow: "bg-amber-500" },
          { label: "Avg match score", value: stats.avgScore !== null ? `${stats.avgScore}%` : "—", sub: `${stats.scored} scored`, color: "from-emerald-500/20 to-emerald-500/5", glow: "bg-emerald-500" },
        ].map((card) => (
          <div key={card.label} className={`relative glass rounded-2xl p-5 overflow-hidden gradient-border`}>
            <div className={`absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl opacity-20 ${card.glow}`} />
            <div className={`relative text-3xl font-bold text-white tabular-nums`}>
              {typeof card.value === "number" ? card.value.toLocaleString() : card.value}
            </div>
            <div className="relative mt-1">
              <p className="text-xs font-semibold text-white/50">{card.label}</p>
              <p className="text-[10px] text-white/25 mt-0.5">{card.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Funnel */}
        <div className="glass rounded-2xl p-5 space-y-4 gradient-border">
          <h3 className="text-sm font-semibold text-white/60 tracking-wide">Application Funnel</h3>
          {apps.length === 0 ? (
            <p className="text-xs text-white/20 py-6 text-center">No applications yet</p>
          ) : (
            <FunnelChart apps={apps} />
          )}
          <div className="pt-2 border-t border-white/[0.05] flex items-center justify-between text-[10px] text-white/25">
            <span>{stats.counts.offer ?? 0} offer{(stats.counts.offer ?? 0) !== 1 ? "s" : ""}</span>
            <span>{stats.counts.rejected ?? 0} rejected</span>
          </div>
        </div>

        {/* Weekly activity */}
        <div className="glass rounded-2xl p-5 space-y-4 gradient-border">
          <h3 className="text-sm font-semibold text-white/60 tracking-wide">Weekly Activity (12w)</h3>
          {apps.length === 0 ? (
            <p className="text-xs text-white/20 py-6 text-center">No activity yet</p>
          ) : (
            <WeeklyChart apps={apps} />
          )}
          <p className="text-[10px] text-white/20">Applications submitted per week</p>
        </div>

        {/* Match score distribution */}
        <div className="glass rounded-2xl p-5 space-y-4 gradient-border">
          <h3 className="text-sm font-semibold text-white/60 tracking-wide">Match Score Distribution</h3>
          <MatchScoreDist apps={apps} />
        </div>
      </div>

      {/* Status breakdown + top companies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Status breakdown */}
        <div className="glass rounded-2xl p-5 space-y-4 gradient-border">
          <h3 className="text-sm font-semibold text-white/60 tracking-wide">Status Breakdown</h3>
          <div className="space-y-2.5">
            {STATUS_ORDER.filter((s) => (stats.counts[s] ?? 0) > 0).map((status) => {
              const count = stats.counts[status] ?? 0;
              const cfg = STATUS_COLORS[status];
              const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
              return (
                <div key={status} className="flex items-center gap-3">
                  <span className={`text-xs capitalize font-medium w-20 shrink-0 ${cfg.text}`}>{status}</span>
                  <MiniBar value={count} max={stats.total} color={cfg.bar} />
                  <span className="text-xs text-white/30 tabular-nums w-10 text-right shrink-0">{count} <span className="text-white/15">({pct}%)</span></span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top companies */}
        <div className="glass rounded-2xl p-5 space-y-4 gradient-border">
          <h3 className="text-sm font-semibold text-white/60 tracking-wide">Top Companies Applied</h3>
          <TopCompanies apps={apps} />
        </div>
      </div>
    </div>
  );
}
