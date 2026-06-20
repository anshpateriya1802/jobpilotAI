"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { useJobs } from "@/hooks/useJobs";
import { useApplications } from "@/hooks/useApplications";
import type { ApplicationStatus } from "@/types";

const STATUS_CONFIG: Record<ApplicationStatus, { dot: string; pill: string; bar: string }> = {
  saved:      { dot: "bg-white/20",    pill: "bg-white/5 text-white/40",          bar: "from-white/20 to-white/10" },
  applying:   { dot: "bg-blue-400",    pill: "bg-blue-500/10 text-blue-400",       bar: "from-blue-500 to-blue-400" },
  applied:    { dot: "bg-indigo-400",  pill: "bg-indigo-500/10 text-indigo-400",   bar: "from-indigo-500 to-indigo-400" },
  screening:  { dot: "bg-amber-400",   pill: "bg-amber-500/10 text-amber-400",     bar: "from-amber-500 to-amber-400" },
  interview:  { dot: "bg-orange-400",  pill: "bg-orange-500/10 text-orange-400",   bar: "from-orange-500 to-orange-400" },
  offer:      { dot: "bg-emerald-400", pill: "bg-emerald-500/10 text-emerald-400", bar: "from-emerald-500 to-emerald-400" },
  rejected:   { dot: "bg-red-400",     pill: "bg-red-500/10 text-red-400",         bar: "from-red-500 to-red-400" },
  withdrawn:  { dot: "bg-white/20",    pill: "bg-white/5 text-white/30",           bar: "from-white/10 to-white/5" },
};

function useCountUp(target: number, duration = 800) {
  const [value, setValue] = useState(0);
  const prevTarget = useRef(0);

  useEffect(() => {
    if (target === prevTarget.current) return;
    prevTarget.current = target;
    if (target === 0) { setValue(0); return; }

    const start = Date.now();
    const startVal = value;
    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(startVal + (target - startVal) * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target]);

  return value;
}

function StatCard({
  label, value, icon, gradient, glow, href, delay = 0,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  gradient: string;
  glow: string;
  href?: string;
  delay?: number;
}) {
  const count = useCountUp(value);

  const inner = (
    <div
      className="relative glass glass-hover rounded-2xl p-5 overflow-hidden cursor-pointer animate-fade-up gradient-border"
      style={{ animationDelay: `${delay}ms` }}
    >
      {/* Glow blob */}
      <div className={`absolute -top-8 -right-8 w-28 h-28 rounded-full blur-2xl opacity-25 ${glow}`} />

      <div className="relative space-y-4">
        {/* Icon */}
        <div className={`inline-flex p-2.5 rounded-xl bg-gradient-to-br ${gradient} bg-opacity-10`}>
          <span className="text-white/80">{icon}</span>
        </div>
        {/* Value */}
        <div>
          <p className="text-3xl font-bold text-white tracking-tight tabular-nums animate-count-up"
            style={{ animationDelay: `${delay + 100}ms` }}>
            {count.toLocaleString()}
          </p>
          <p className="text-sm text-white/40 mt-0.5 font-medium">{label}</p>
        </div>
      </div>
    </div>
  );

  return href ? <Link href={href}>{inner}</Link> : <div>{inner}</div>;
}

export default function DashboardPage() {
  const { user } = useAuthStore();
  const { data: jobs } = useJobs();
  const { data: applications } = useApplications();

  const statusCounts = applications?.items.reduce<Record<string, number>>((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {}) ?? {};

  const firstName = user?.full_name?.split(" ")[0] ?? null;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex items-start justify-between animate-fade-up">
        <div>
          <p className="text-white/30 text-sm mb-1 font-medium tracking-wide">{greeting}</p>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {firstName ? <>{firstName}'s <span className="text-gradient">Overview</span></> : <span className="text-gradient">Overview</span>}
          </h1>
        </div>
        <Link
          href="/dashboard/jobs"
          className="relative inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold transition-all hover:scale-105 active:scale-95 overflow-hidden group"
          style={{
            background: "linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)",
            boxShadow: "0 4px 20px rgba(124,58,237,0.3), inset 0 1px 0 rgba(255,255,255,0.15)",
          }}
        >
          <span className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          Search Jobs
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Jobs in board"
          value={jobs?.total ?? 0}
          href="/dashboard/jobs"
          gradient="from-violet-500/30 to-violet-500/10"
          glow="bg-violet-500"
          delay={0}
          icon={<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>}
        />
        <StatCard
          label="Applications"
          value={applications?.total ?? 0}
          href="/dashboard/applications"
          gradient="from-pink-500/30 to-pink-500/10"
          glow="bg-pink-500"
          delay={80}
          icon={<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>}
        />
        <StatCard
          label="Interviews"
          value={statusCounts["interview"] ?? 0}
          gradient="from-orange-500/30 to-orange-500/10"
          glow="bg-orange-500"
          delay={160}
          icon={<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>}
        />
        <StatCard
          label="Offers"
          value={statusCounts["offer"] ?? 0}
          gradient="from-emerald-500/30 to-emerald-500/10"
          glow="bg-emerald-500"
          delay={240}
          icon={<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><polyline points="20 6 9 17 4 12"/></svg>}
        />
      </div>

      {/* Pipeline + recent */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

        {/* Pipeline */}
        <div className="lg:col-span-2 glass rounded-2xl p-5 space-y-4 animate-fade-up delay-300 gradient-border">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white/70 tracking-wide">Pipeline</h3>
            <Link href="/dashboard/applications" className="text-xs text-violet-400 hover:text-violet-300 transition-colors font-medium">
              View all →
            </Link>
          </div>
          <div className="space-y-3">
            {(["applying","applied","screening","interview","offer","rejected"] as ApplicationStatus[]).map((s, i) => {
              const count = statusCounts[s] ?? 0;
              const total = applications?.total || 1;
              const pct = Math.round((count / total) * 100);
              const cfg = STATUS_CONFIG[s];
              return (
                <div key={s} className="space-y-1.5 animate-fade-up" style={{ animationDelay: `${350 + i * 50}ms` }}>
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                      <span className="text-white/50 capitalize font-medium">{s}</span>
                    </div>
                    <span className="text-white/30 tabular-nums">{count}</span>
                  </div>
                  <div className="h-1 bg-white/[0.04] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${cfg.bar} transition-all duration-700 ease-out`}
                      style={{ width: `${pct}%`, transitionDelay: `${400 + i * 60}ms` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent applications */}
        <div className="lg:col-span-3 glass rounded-2xl p-5 space-y-4 animate-fade-up delay-300 gradient-border">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white/70 tracking-wide">Recent Applications</h3>
            <Link href="/dashboard/applications" className="text-xs text-violet-400 hover:text-violet-300 transition-colors font-medium">
              View all →
            </Link>
          </div>

          {!applications?.items.length ? (
            <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
              <div className="w-12 h-12 rounded-2xl glass flex items-center justify-center text-white/20">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              </div>
              <div>
                <p className="text-white/30 text-sm font-medium">No applications yet</p>
                <p className="text-white/15 text-xs mt-0.5">Search and save jobs to start tracking</p>
              </div>
              <Link href="/dashboard/jobs" className="text-xs text-violet-400 hover:text-violet-300 transition-colors font-semibold">
                Find jobs →
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {applications.items.slice(0, 6).map((app, i) => (
                <div
                  key={app.id}
                  className="flex items-center gap-3 p-3 rounded-xl glass-hover bg-white/[0.02] border border-white/[0.04] animate-fade-up"
                  style={{ animationDelay: `${400 + i * 50}ms` }}
                >
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500/25 to-pink-500/15 border border-white/[0.06] flex items-center justify-center text-white/60 text-xs font-bold shrink-0">
                    {(app.job?.company?.[0] ?? "?").toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white/80 truncate">{app.job?.title ?? "Unknown role"}</p>
                    <p className="text-xs text-white/30 truncate">{app.job?.company ?? "—"}</p>
                  </div>
                  <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold capitalize shrink-0 ${STATUS_CONFIG[app.status]?.pill ?? "bg-white/5 text-white/30"}`}>
                    {app.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resume nudge */}
      {!user?.has_resume && (
        <div className="relative glass rounded-2xl p-5 flex items-center gap-4 animate-fade-up delay-500 overflow-hidden gradient-border">
          <div className="absolute inset-0 bg-gradient-to-r from-violet-500/5 to-pink-500/5" />
          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/20 to-pink-500/10 flex items-center justify-center text-violet-300 shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="12" y1="18" x2="12" y2="12"/>
              <line x1="9" y1="15" x2="15" y2="15"/>
            </svg>
          </div>
          <div className="relative flex-1 min-w-0">
            <p className="text-sm font-semibold text-white/80">Upload your resume to enable AI matching</p>
            <p className="text-xs text-white/35 mt-0.5">PDF or DOCX — parsed automatically in seconds</p>
          </div>
          <Link
            href="/dashboard/profile"
            className="relative shrink-0 text-xs px-4 py-2 rounded-xl font-semibold text-white transition-all hover:scale-105"
            style={{
              background: "linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)",
              boxShadow: "0 4px 16px rgba(124,58,237,0.3)",
            }}
          >
            Upload
          </Link>
        </div>
      )}
    </div>
  );
}
