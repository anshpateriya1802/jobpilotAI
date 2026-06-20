"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth";
import { LogoFull } from "@/components/Logo";

const FEATURES = [
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
      </svg>
    ),
    label: "Multi-platform scraping",
    sub: "LinkedIn, Naukri, Internshala & more",
  },
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
      </svg>
    ),
    label: "Application pipeline",
    sub: "Track every stage automatically",
  },
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
        <polyline points="22,6 12,13 2,6"/>
      </svg>
    ),
    label: "Gmail integration",
    sub: "Auto-detect company replies",
  },
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
      </svg>
    ),
    label: "AI resume parsing",
    sub: "Smart skill & project extraction",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { login, isLoading } = useAuthStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.message || "Invalid credentials");
    }
  };

  return (
    <div className="min-h-screen flex bg-[#05040e] overflow-hidden">

      {/* Animated background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="animate-orb-1 absolute -top-60 -left-60 w-[700px] h-[700px] rounded-full bg-violet-700/12 blur-[130px]" />
        <div className="animate-orb-2 absolute top-1/2 -right-60 w-[600px] h-[600px] rounded-full bg-pink-700/10 blur-[130px]" />
        <div className="animate-orb-3 absolute -bottom-40 left-1/4 w-[500px] h-[500px] rounded-full bg-indigo-700/8 blur-[120px]" />
      </div>

      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-[52%] flex-col relative overflow-hidden">

        {/* Subtle grid */}
        <div className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        <div className="relative flex flex-col h-full p-12 justify-between z-10">
          {/* Logo */}
          <div className="animate-fade-in">
            <LogoFull />
          </div>

          {/* Main copy */}
          <div className="space-y-8 animate-fade-up delay-100">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass text-[11px] font-semibold tracking-widest text-violet-300 uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
                AI-Powered Career OS
              </div>
              <h1 className="text-5xl font-bold text-white leading-[1.1] tracking-tight">
                Your career,<br />
                on <span className="text-gradient">autopilot.</span>
              </h1>
              <p className="text-white/40 text-lg leading-relaxed max-w-md">
                Scrape thousands of jobs, track every application, and never miss a reply — all in one place.
              </p>
            </div>

            {/* Feature cards */}
            <div className="grid grid-cols-2 gap-3 max-w-lg">
              {FEATURES.map((f, i) => (
                <div
                  key={f.label}
                  className={`glass glass-hover p-4 rounded-2xl animate-fade-up`}
                  style={{ animationDelay: `${200 + i * 80}ms` }}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 p-2 rounded-xl bg-gradient-to-br from-violet-500/20 to-pink-500/10 text-violet-300 shrink-0">
                      {f.icon}
                    </div>
                    <div>
                      <p className="text-white/80 text-sm font-medium leading-tight">{f.label}</p>
                      <p className="text-white/30 text-xs mt-0.5 leading-tight">{f.sub}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Social proof */}
          <div className="flex items-center gap-4 animate-fade-in delay-600">
            <div className="flex -space-x-2.5">
              {["AP", "MK", "SR", "JL", "NR"].map((i, idx) => (
                <div
                  key={i}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[10px] font-bold border-2 border-[#05040e] shadow-lg"
                  style={{
                    background: `hsl(${260 + idx * 25}, 70%, 55%)`,
                  }}
                >
                  {i}
                </div>
              ))}
            </div>
            <div>
              <div className="flex items-center gap-0.5 text-amber-400">
                {[...Array(5)].map((_, i) => (
                  <svg key={i} width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                  </svg>
                ))}
              </div>
              <p className="text-white/25 text-xs mt-0.5">Trusted by 2,000+ job seekers</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 relative z-10">
        <div className="w-full max-w-[360px] space-y-7 animate-scale-in">
          {/* Mobile logo */}
          <div className="flex lg:hidden justify-center mb-2">
            <LogoFull />
          </div>

          {/* Form card */}
          <div className="glass rounded-3xl p-8 gradient-border">
            <div className="space-y-2 mb-7">
              <h2 className="text-2xl font-bold text-white tracking-tight">Welcome back</h2>
              <p className="text-white/35 text-sm">Sign in to continue your search</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/50 tracking-wide uppercase">Email</label>
                <div className={`relative rounded-xl transition-all duration-200 ${focused === "email" ? "ring-1 ring-violet-500/50" : ""}`}>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => setFocused("email")}
                    onBlur={() => setFocused(null)}
                    required
                    placeholder="you@example.com"
                    className="w-full px-4 py-3 rounded-xl bg-white/[0.05] border border-white/[0.08] text-white placeholder-white/20 focus:outline-none text-sm transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/50 tracking-wide uppercase">Password</label>
                <div className={`relative rounded-xl transition-all duration-200 ${focused === "password" ? "ring-1 ring-violet-500/50" : ""}`}>
                  <input
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setFocused("password")}
                    onBlur={() => setFocused(null)}
                    required
                    placeholder="••••••••"
                    className="w-full px-4 py-3 pr-11 rounded-xl bg-white/[0.05] border border-white/[0.08] text-white placeholder-white/20 focus:outline-none text-sm transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/60 transition-colors"
                    tabIndex={-1}
                  >
                    {showPw ? (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    ) : (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="relative w-full py-3 rounded-xl font-semibold text-sm text-white overflow-hidden transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed group"
                style={{
                  background: "linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)",
                  boxShadow: "0 4px 24px rgba(124, 58, 237, 0.35), inset 0 1px 0 rgba(255,255,255,0.15)",
                }}
              >
                <span className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Signing in…
                  </span>
                ) : "Sign in"}
              </button>
            </form>
          </div>

          <p className="text-center text-white/25 text-sm">
            No account?{" "}
            <Link href="/register" className="text-violet-400 hover:text-violet-300 font-semibold transition-colors">
              Create one free →
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
