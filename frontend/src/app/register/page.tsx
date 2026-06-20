"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth";
import { LogoFull } from "@/components/Logo";

const STEPS = [
  { step: "01", label: "Upload your resume", desc: "AI parses and structures your experience automatically" },
  { step: "02", label: "Set your preferences", desc: "Role, location, experience level, salary range" },
  { step: "03", label: "Let it run", desc: "Track applications and catch every company reply" },
];

export default function RegisterPage() {
  const router = useRouter();
  const { register, isLoading } = useAuthStore();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await register(email, password, fullName || undefined);
      router.push("/dashboard");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.message || "Registration failed");
    }
  };

  const inputClass = (name: string) =>
    `w-full px-4 py-3 rounded-xl bg-white/[0.05] border text-white placeholder-white/20 focus:outline-none text-sm transition-all ${
      focused === name ? "border-violet-500/50" : "border-white/[0.08]"
    }`;

  return (
    <div className="min-h-screen flex bg-[#05040e] overflow-hidden">

      {/* Animated background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="animate-orb-1 absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-indigo-700/12 blur-[130px]" />
        <div className="animate-orb-2 absolute bottom-0 -left-40 w-[500px] h-[500px] rounded-full bg-violet-700/10 blur-[120px]" />
      </div>

      {/* Left panel */}
      <div className="hidden lg:flex lg:w-[52%] flex-col relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="relative flex flex-col h-full p-12 justify-between z-10">
          <div className="animate-fade-in">
            <LogoFull />
          </div>

          <div className="space-y-8 animate-fade-up delay-100">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass text-[11px] font-semibold tracking-widest text-pink-300 uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-pink-400 animate-pulse" />
                Free forever · No credit card
              </div>
              <h1 className="text-5xl font-bold text-white leading-[1.1] tracking-tight">
                Land your<br />
                <span className="text-gradient">dream job faster.</span>
              </h1>
              <p className="text-white/40 text-lg leading-relaxed max-w-md">
                Set up once. Let AI handle the tedious search while you focus on preparing.
              </p>
            </div>

            <div className="space-y-3 max-w-md">
              {STEPS.map((s, i) => (
                <div
                  key={s.step}
                  className="glass glass-hover p-4 rounded-2xl flex items-start gap-4 animate-fade-up"
                  style={{ animationDelay: `${200 + i * 80}ms` }}
                >
                  <span className="text-gradient font-mono text-xs font-bold shrink-0 mt-0.5 tracking-wider">{s.step}</span>
                  <div>
                    <p className="text-white/80 text-sm font-semibold">{s.label}</p>
                    <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-white/20 text-sm animate-fade-in delay-600">Free to use · No spam · Cancel anytime</p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 relative z-10">
        <div className="w-full max-w-[360px] space-y-7 animate-scale-in">
          <div className="flex lg:hidden justify-center mb-2">
            <LogoFull />
          </div>

          <div className="glass rounded-3xl p-8 gradient-border">
            <div className="space-y-2 mb-7">
              <h2 className="text-2xl font-bold text-white tracking-tight">Create your account</h2>
              <p className="text-white/35 text-sm">Start your smarter job search today</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/50 tracking-wide uppercase">Full name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onFocus={() => setFocused("name")}
                  onBlur={() => setFocused(null)}
                  placeholder="John Doe"
                  className={inputClass("name")}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/50 tracking-wide uppercase">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onFocus={() => setFocused("email")}
                  onBlur={() => setFocused(null)}
                  required
                  placeholder="you@example.com"
                  className={inputClass("email")}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/50 tracking-wide uppercase">Password</label>
                <div className={`relative rounded-xl transition-all ${focused === "password" ? "ring-1 ring-violet-500/50" : ""}`}>
                  <input
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setFocused("password")}
                    onBlur={() => setFocused(null)}
                    required
                    minLength={8}
                    placeholder="Min 8 characters"
                    className={`${inputClass("__")} pr-11`}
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
                className="relative w-full py-3 rounded-xl font-semibold text-sm text-white overflow-hidden transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 group"
                style={{
                  background: "linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)",
                  boxShadow: "0 4px 24px rgba(124,58,237,0.35), inset 0 1px 0 rgba(255,255,255,0.15)",
                }}
              >
                <span className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Creating account…
                  </span>
                ) : "Create account →"}
              </button>
            </form>
          </div>

          <p className="text-center text-white/25 text-sm">
            Already have an account?{" "}
            <Link href="/login" className="text-violet-400 hover:text-violet-300 font-semibold transition-colors">
              Sign in →
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
