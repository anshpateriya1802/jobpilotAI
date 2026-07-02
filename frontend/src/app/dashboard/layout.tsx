"use client";
import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { LogoFull } from "@/components/Logo";

const NAV = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    href: "/dashboard/jobs",
    label: "Jobs",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
        <line x1="12" y1="12" x2="12" y2="16" /><line x1="10" y1="14" x2="14" y2="14" />
      </svg>
    ),
  },
  {
    href: "/dashboard/applications",
    label: "Applications",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
  },
  {
    href: "/dashboard/analytics",
    label: "Analytics",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
  {
    href: "/dashboard/hr-contacts",
    label: "HR Contacts",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
  },
  {
    href: "/dashboard/profile",
    label: "Profile",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
      </svg>
    ),
  },
];

function Avatar({ name, email }: { name?: string | null; email?: string }) {
  const initials = name
    ? name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)
    : email?.[0]?.toUpperCase() ?? "?";
  return (
    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-lg shadow-violet-500/25">
      {initials}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, accessToken, logout, fetchMe, _hydrated } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!_hydrated) return;
    if (!accessToken) { router.push("/login"); return; }
    if (!user) fetchMe().catch(() => { logout(); router.push("/login"); });
  }, [_hydrated, accessToken]);

  if (!_hydrated || !accessToken) return (
    <div className="min-h-screen flex items-center justify-center bg-[#05040e]">
      <div className="relative">
        <div className="w-8 h-8 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
        <div className="absolute inset-0 w-8 h-8 border-2 border-pink-500/20 border-b-pink-500 rounded-full animate-spin [animation-direction:reverse] [animation-duration:1.4s]" />
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#05040e] text-foreground overflow-hidden relative">

      {/* Animated background orbs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="animate-orb-1 absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-violet-600/10 blur-[120px]" />
        <div className="animate-orb-2 absolute top-1/3 -right-40 w-[450px] h-[450px] rounded-full bg-pink-600/8 blur-[120px]" />
        <div className="animate-orb-3 absolute -bottom-40 left-1/3 w-[400px] h-[400px] rounded-full bg-indigo-600/8 blur-[100px]" />
      </div>

      {/* Sidebar */}
      <aside
        className={`${collapsed ? "w-[64px]" : "w-[220px]"} relative z-20 shrink-0 flex flex-col glass-sidebar transition-all duration-300 ease-out`}
      >
        {/* Logo */}
        <div className="h-[60px] flex items-center px-4 border-b border-white/[0.05]">
          <div className="flex-1 min-w-0">
            <LogoFull collapsed={collapsed} />
          </div>
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="ml-1 shrink-0 w-6 h-6 flex items-center justify-center rounded-md text-white/20 hover:text-white/50 hover:bg-white/5 transition-all"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              {collapsed ? <path d="M9 18l6-6-6-6" /> : <path d="M15 18l-6-6 6-6" />}
            </svg>
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-hidden">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group overflow-hidden ${
                  active
                    ? "text-white"
                    : "text-white/35 hover:text-white/70 hover:bg-white/[0.04]"
                }`}
              >
                {active && (
                  <span className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600/20 to-pink-600/10 border border-white/[0.08]" />
                )}
                {active && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 rounded-r-full bg-gradient-to-b from-violet-400 to-pink-400" />
                )}
                <span className={`relative shrink-0 transition-colors ${active ? "text-violet-300" : "group-hover:text-white/60"}`}>
                  {item.icon}
                </span>
                {!collapsed && (
                  <span className="relative truncate">{item.label}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User */}
        <div className="p-3 border-t border-white/[0.05]">
          {collapsed ? (
            <div className="flex justify-center">
              <Avatar name={user?.full_name} email={user?.email} />
            </div>
          ) : (
            <div className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.04] transition-all group">
              <Avatar name={user?.full_name} email={user?.email} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white/80 truncate">{user?.full_name || "User"}</p>
                <p className="text-[10px] text-white/30 truncate">{user?.email}</p>
              </div>
              <button
                onClick={() => { logout(); router.push("/login"); }}
                className="text-white/15 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                title="Sign out"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main */}
      <main className="relative z-10 flex-1 overflow-auto">
        <div className="p-6 max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
