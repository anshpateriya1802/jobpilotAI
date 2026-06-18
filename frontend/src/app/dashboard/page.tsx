"use client";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { useJobs } from "@/hooks/useJobs";
import { useApplications } from "@/hooks/useApplications";
import type { ApplicationStatus } from "@/types";

const STATUS_DOT: Record<ApplicationStatus, string> = {
  saved: "bg-white/20",
  applying: "bg-blue-400",
  applied: "bg-indigo-400",
  screening: "bg-yellow-400",
  interview: "bg-orange-400",
  offer: "bg-emerald-400",
  rejected: "bg-red-400",
  withdrawn: "bg-white/20",
};

const STATUS_PILL: Record<ApplicationStatus, string> = {
  saved: "bg-white/5 text-white/40",
  applying: "bg-blue-500/10 text-blue-400",
  applied: "bg-indigo-500/10 text-indigo-400",
  screening: "bg-yellow-500/10 text-yellow-400",
  interview: "bg-orange-500/10 text-orange-400",
  offer: "bg-emerald-500/10 text-emerald-400",
  rejected: "bg-red-500/10 text-red-400",
  withdrawn: "bg-white/5 text-white/30",
};

function StatCard({
  label,
  value,
  icon,
  accent,
  sub,
  href,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  accent: string;
  sub?: string;
  href?: string;
}) {
  const inner = (
    <div className="relative overflow-hidden p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-white/[0.12] hover:bg-white/[0.05] transition-all group cursor-pointer">
      <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl opacity-10 ${accent}`} />
      <div className="relative space-y-4">
        <div className={`inline-flex p-2 rounded-xl bg-white/5 text-white/50 group-hover:text-white/80 transition-colors ${accent.replace("bg-", "group-hover:text-").split(" ")[0]}`}>
          {icon}
        </div>
        <div>
          <p className="text-3xl font-bold text-white tracking-tight">{value.toLocaleString()}</p>
          <p className="text-sm text-white/40 mt-0.5">{label}</p>
          {sub && <p className="text-xs text-white/25 mt-1">{sub}</p>}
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
      <div className="flex items-start justify-between">
        <div>
          <p className="text-white/30 text-sm mb-1">{greeting}</p>
          <h1 className="text-2xl font-bold text-white">
            {firstName ? `${firstName}'s Overview` : "Overview"}
          </h1>
        </div>
        <Link
          href="/dashboard/jobs"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-sm font-semibold transition-all shadow-lg shadow-violet-500/20"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          Search Jobs
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Jobs found"
          value={jobs?.total ?? 0}
          href="/dashboard/jobs"
          accent="bg-violet-500"
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>}
        />
        <StatCard
          label="Applications"
          value={applications?.total ?? 0}
          href="/dashboard/applications"
          accent="bg-indigo-500"
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>}
        />
        <StatCard
          label="Interviews"
          value={statusCounts["interview"] ?? 0}
          accent="bg-orange-500"
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>}
        />
        <StatCard
          label="Offers"
          value={statusCounts["offer"] ?? 0}
          accent="bg-emerald-500"
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>}
        />
      </div>

      {/* Pipeline + recent applications */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Pipeline breakdown */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white/70">Pipeline</h3>
            <Link href="/dashboard/applications" className="text-xs text-violet-400 hover:text-violet-300 transition-colors">View all</Link>
          </div>
          <div className="space-y-2.5">
            {(["applying", "applied", "screening", "interview", "offer", "rejected"] as ApplicationStatus[]).map((s) => {
              const count = statusCounts[s] ?? 0;
              const total = applications?.total || 1;
              const pct = Math.round((count / total) * 100);
              return (
                <div key={s} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[s]}`} />
                      <span className="text-white/50 capitalize">{s}</span>
                    </div>
                    <span className="text-white/30">{count}</span>
                  </div>
                  <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent applications */}
        <div className="lg:col-span-3 p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white/70">Recent Applications</h3>
            <Link href="/dashboard/applications" className="text-xs text-violet-400 hover:text-violet-300 transition-colors">View all</Link>
          </div>

          {!applications?.items.length ? (
            <div className="flex flex-col items-center justify-center py-8 text-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-white/5 flex items-center justify-center text-white/20">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              </div>
              <div>
                <p className="text-white/30 text-sm">No applications yet</p>
                <p className="text-white/20 text-xs">Search and save jobs to start tracking</p>
              </div>
              <Link
                href="/dashboard/jobs"
                className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
              >
                Find jobs →
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {applications.items.slice(0, 6).map((app) => (
                <div key={app.id} className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.04] transition-all">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/20 to-indigo-500/20 border border-white/5 flex items-center justify-center text-white/40 text-xs font-bold shrink-0">
                    {(app.job?.company?.[0] ?? "?").toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white/80 truncate">{app.job?.title ?? "Unknown role"}</p>
                    <p className="text-xs text-white/30 truncate">{app.job?.company ?? "—"}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize shrink-0 ${STATUS_PILL[app.status]}`}>
                    {app.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick setup nudge if no resume */}
      {!user?.has_resume && (
        <div className="flex items-center gap-4 p-4 rounded-2xl bg-violet-500/5 border border-violet-500/15">
          <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-400 shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white/70">Upload your resume to enable Auto Apply</p>
            <p className="text-xs text-white/30">PDF or DOCX — AI parses it automatically</p>
          </div>
          <Link
            href="/dashboard/profile"
            className="shrink-0 text-xs px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium transition-colors"
          >
            Upload
          </Link>
        </div>
      )}
    </div>
  );
}
