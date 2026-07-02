"use client";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useGmailStatus, useGmailAuthUrl, useGmailSync, useGmailDisconnect } from "@/hooks/useGmail";
import { useLinkedInStatus, useLinkedInAuthUrl, useLinkedInSaveSession, useLinkedInDisconnect } from "@/hooks/useLinkedIn";

type ParsedResume = {
  name: string | null;
  emails: string[];
  phones: string[];
  linkedin: string | null;
  github: string | null;
  years_of_experience: number | null;
  summary: string | null;
  skills: string[];
  experience: { title: string; company: string | null; dates: string | null; description: string | null }[];
  education: { degree: string | null; institution: string | null; years: string[] }[];
  projects: { name: string; description: string | null; tech: string[] }[];
  certifications: string[];
};

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
        <h3 className="text-sm font-semibold text-white/70">{title}</h3>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function FieldRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-white/30 uppercase tracking-wide">{label}</p>
      <p className={value ? "text-sm text-white/80 font-medium" : "text-sm text-white/20 italic"}>
        {value ?? "Not found"}
      </p>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-white/30 uppercase tracking-widest mb-3">{children}</p>
  );
}

function SkillChip({ label }: { label: string }) {
  return (
    <span className="text-xs px-2.5 py-1 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-300 font-medium">
      {label}
    </span>
  );
}

function TechChip({ label }: { label: string }) {
  return (
    <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/15 text-indigo-300">
      {label}
    </span>
  );
}

function InputField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  min,
  max,
  required,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  type?: string;
  min?: string;
  max?: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-white/50 uppercase tracking-wide">{label}{required && <span className="text-violet-400 ml-0.5">*</span>}</label>
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        min={min}
        max={max}
        required={required}
        className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/80 placeholder-white/15 focus:outline-none focus:border-violet-500/50 focus:bg-violet-500/5 transition-all text-sm"
      />
    </div>
  );
}

function JobPreferencesPanel() {
  const { user, fetchMe } = useAuthStore();
  const [roles, setRoles] = useState<string[]>([]);
  const [roleInput, setRoleInput] = useState("");
  const [locations, setLocations] = useState<string[]>([]);
  const [locInput, setLocInput] = useState("");
  const [workMode, setWorkMode] = useState("any");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setRoles(user.target_roles ?? []);
      setLocations(user.preferred_locations ?? []);
      setWorkMode(user.preferred_work_mode ?? "any");
      setSalaryMin(user.salary_expectation_min?.toString() ?? "");
      setSalaryMax(user.salary_expectation_max?.toString() ?? "");
    }
  }, [user]);

  const addRole = () => {
    const v = roleInput.trim();
    if (v && !roles.includes(v)) { setRoles((r) => [...r, v]); setRoleInput(""); }
  };
  const addLoc = () => {
    const v = locInput.trim();
    if (v && !locations.includes(v)) { setLocations((l) => [...l, v]); setLocInput(""); }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch("/auth/profile", {
        target_roles: JSON.stringify(roles),
        preferred_locations: JSON.stringify(locations),
        preferred_work_mode: workMode,
        salary_expectation_min: salaryMin ? parseInt(salaryMin) : null,
        salary_expectation_max: salaryMax ? parseInt(salaryMax) : null,
      });
      await fetchMe();
      toast.success("Preferences saved");
    } catch {
      toast.error("Failed to save preferences");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Job Preferences">
      <div className="space-y-5">
        {/* Target roles */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-white/50 uppercase tracking-wide">Target roles</label>
          <div className="flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <span key={r} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300/80 border border-indigo-500/15">
                {r}
                <button onClick={() => setRoles((arr) => arr.filter((x) => x !== r))} className="text-indigo-400/40 hover:text-red-400 ml-0.5">×</button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={roleInput} onChange={(e) => setRoleInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addRole())}
              placeholder="e.g. Software Engineer"
              className="flex-1 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/80 text-xs placeholder-white/20 focus:outline-none focus:border-violet-500/40"
            />
            <button onClick={addRole} className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/40 text-xs transition-colors">Add</button>
          </div>
        </div>

        {/* Preferred locations */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-white/50 uppercase tracking-wide">Preferred locations</label>
          <div className="flex flex-wrap gap-1.5">
            {locations.map((l) => (
              <span key={l} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300/80 border border-emerald-500/15">
                {l}
                <button onClick={() => setLocations((arr) => arr.filter((x) => x !== l))} className="text-emerald-400/40 hover:text-red-400 ml-0.5">×</button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={locInput} onChange={(e) => setLocInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLoc())}
              placeholder="e.g. San Francisco, Remote"
              className="flex-1 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/80 text-xs placeholder-white/20 focus:outline-none focus:border-violet-500/40"
            />
            <button onClick={addLoc} className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/40 text-xs transition-colors">Add</button>
          </div>
        </div>

        {/* Work mode + salary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-white/50 uppercase tracking-wide">Work mode</label>
            <select
              value={workMode} onChange={(e) => setWorkMode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/70 text-sm focus:outline-none focus:border-violet-500/40"
            >
              {["any", "remote", "hybrid", "onsite"].map((m) => (
                <option key={m} value={m} className="bg-[#0a0915]">{m.charAt(0).toUpperCase() + m.slice(1)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-white/50 uppercase tracking-wide">Salary min (USD/yr)</label>
            <input
              type="number" value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)}
              placeholder="e.g. 80000"
              className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/80 text-sm placeholder-white/20 focus:outline-none focus:border-violet-500/40"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-white/50 uppercase tracking-wide">Salary max (USD/yr)</label>
            <input
              type="number" value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)}
              placeholder="e.g. 150000"
              className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/80 text-sm placeholder-white/20 focus:outline-none focus:border-violet-500/40"
            />
          </div>
        </div>

        <button
          onClick={handleSave} disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm transition-all disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save preferences"}
        </button>
      </div>
    </Panel>
  );
}

export default function ProfilePage() {
  const { user, fetchMe } = useAuthStore();
  const searchParams = useSearchParams();
  const [saving, setSaving] = useState(false);

  const { data: gmailStatus } = useGmailStatus();
  const gmailAuthUrl = useGmailAuthUrl();
  const gmailSync = useGmailSync();
  const gmailDisconnect = useGmailDisconnect();

  const { data: linkedInStatus } = useLinkedInStatus();
  const linkedInAuthUrl = useLinkedInAuthUrl();
  const linkedInSaveSession = useLinkedInSaveSession();
  const linkedInDisconnect = useLinkedInDisconnect();
  const [liAtInput, setLiAtInput] = useState("");
  const [showLiAtInput, setShowLiAtInput] = useState(false);
  const [noteTemplate, setNoteTemplate] = useState("");
  const [cookieStatus, setCookieStatus] = useState<"unchecked" | "valid" | "expired" | "checking">("unchecked");

  useEffect(() => {
    if (searchParams.get("gmail") === "connected") {
      toast.success("Gmail connected successfully");
      fetchMe();
    }
    if (searchParams.get("linkedin") === "connected") {
      toast.success("LinkedIn OAuth connected — profile synced");
      fetchMe();
    }
    if (searchParams.get("linkedin") === "error") {
      toast.error("LinkedIn connection failed — try again");
    }
  }, [searchParams]);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    headline: "",
    location: "",
    linkedin_url: "",
    years_of_experience: "",
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const { data: parsedData, refetch: refetchParsed } = useQuery<{
    parsed: ParsedResume;
    raw_text_preview: string;
  }>({
    queryKey: ["resume-parsed"],
    queryFn: async () => (await api.get("/auth/resume/parsed")).data,
    enabled: !!user?.has_resume,
    retry: false,
  });

  useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name ?? "",
        phone: user.phone ?? "",
        headline: user.headline ?? "",
        location: user.location ?? "",
        linkedin_url: user.linkedin_url ?? "",
        years_of_experience: user.years_of_experience?.toString() ?? "",
      });
      setNoteTemplate((user as any).linkedin_note_template ?? "");
    }
  }, [user]);

  const setField = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch("/auth/profile", {
        ...form,
        years_of_experience: form.years_of_experience ? parseInt(form.years_of_experience) : null,
      });
      await fetchMe();
      toast.success("Profile saved");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const uploadResume = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/auth/resume", fd);
      return data;
    },
    onSuccess: async () => {
      await fetchMe();
      setResumeFile(null);
      if (fileRef.current) fileRef.current.value = "";
      refetchParsed();
      toast.success("Resume uploaded and parsed");
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Upload failed"),
  });

  return (
    <div className="max-w-2xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Profile</h1>
        <p className="text-white/30 text-sm mt-1">Complete your profile to enable Auto Apply</p>
      </div>

      {/* Basic info */}
      <Panel title="Basic Info">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Full name" value={form.full_name} onChange={setField("full_name")} placeholder="John Doe" />
            <InputField label="Phone" value={form.phone} onChange={setField("phone")} placeholder="+1 555 000 0000" required />
          </div>
          <InputField label="Headline" value={form.headline} onChange={setField("headline")} placeholder="Senior Frontend Engineer" />
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Location" value={form.location} onChange={setField("location")} placeholder="San Francisco, CA" />
            <InputField label="Years of experience" type="number" min="0" max="50" value={form.years_of_experience} onChange={setField("years_of_experience")} />
          </div>
          <InputField label="LinkedIn URL" value={form.linkedin_url} onChange={setField("linkedin_url")} placeholder="https://linkedin.com/in/you" />

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm transition-all shadow-lg shadow-violet-500/20 disabled:opacity-50"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving…
                </span>
              ) : "Save profile"}
            </button>
          </div>
        </form>
      </Panel>

      {/* Job Preferences */}
      <JobPreferencesPanel />

      {/* Resume */}
      <Panel title="Resume">
        <div className="space-y-4">
          {user?.has_resume && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
              <div>
                <p className="text-sm font-medium text-emerald-300">Resume uploaded</p>
                <p className="text-xs text-emerald-400/60">Parsed and ready for auto-apply</p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-medium text-white/50 uppercase tracking-wide">
              {user?.has_resume ? "Replace resume" : "Upload resume"}
            </label>
            <p className="text-xs text-white/25">PDF or DOCX — parsed automatically to fill application forms</p>
            <div className="flex items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.doc"
                onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/60 hover:text-white/80 hover:bg-white/8 text-sm font-medium transition-all"
              >
                Choose file
              </button>
              {resumeFile && (
                <span className="text-sm text-white/40 truncate max-w-[200px]">{resumeFile.name}</span>
              )}
            </div>
            {resumeFile && (
              <button
                type="button"
                onClick={() => uploadResume.mutate(resumeFile)}
                disabled={uploadResume.isPending}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm transition-all shadow-lg shadow-violet-500/20 disabled:opacity-50"
              >
                {uploadResume.isPending ? (
                  <span className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Uploading…
                  </span>
                ) : "Upload Resume"}
              </button>
            )}
          </div>
        </div>
      </Panel>

      {/* Parsed resume data */}
      {user?.has_resume && parsedData && (
        <Panel
          title="Extracted from Resume"
          action={
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="text-xs text-white/30 hover:text-violet-400 transition-colors"
            >
              {showRaw ? "Hide raw" : "Show raw text"}
            </button>
          }
        >
          <div className="space-y-6">
            {/* Contact */}
            <div>
              <SectionLabel>Contact</SectionLabel>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <FieldRow label="Name" value={parsedData.parsed.name} />
                <FieldRow label="Years exp." value={parsedData.parsed.years_of_experience != null ? String(parsedData.parsed.years_of_experience) : null} />
                <FieldRow label="Emails" value={parsedData.parsed.emails.join(", ") || null} />
                <FieldRow label="Phones" value={parsedData.parsed.phones.join(", ") || null} />
                <FieldRow label="LinkedIn" value={parsedData.parsed.linkedin} />
                <FieldRow label="GitHub" value={parsedData.parsed.github} />
              </div>
            </div>

            {/* Summary */}
            {parsedData.parsed.summary && (
              <div>
                <SectionLabel>Summary</SectionLabel>
                <p className="text-sm text-white/50 whitespace-pre-line leading-relaxed">{parsedData.parsed.summary}</p>
              </div>
            )}

            {/* Skills */}
            {parsedData.parsed.skills.length > 0 && (
              <div>
                <SectionLabel>Skills ({parsedData.parsed.skills.length} detected)</SectionLabel>
                <div className="flex flex-wrap gap-1.5">
                  {parsedData.parsed.skills.map((s) => <SkillChip key={s} label={s} />)}
                </div>
              </div>
            )}

            {/* Experience */}
            {parsedData.parsed.experience.length > 0 && (
              <div>
                <SectionLabel>Work Experience ({parsedData.parsed.experience.length})</SectionLabel>
                <div className="space-y-4">
                  {parsedData.parsed.experience.map((e, i) => (
                    <div key={i} className="border-l-2 border-violet-500/20 pl-4 space-y-1">
                      <p className="text-sm font-semibold text-white/80">{e.title}</p>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {e.company && <span className="text-white/40">{e.company}</span>}
                        {e.dates && <span className="text-white/25">{e.dates}</span>}
                      </div>
                      {e.description && (
                        <p className="text-xs text-white/30 line-clamp-3 leading-relaxed">{e.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Education */}
            {parsedData.parsed.education.length > 0 && (
              <div>
                <SectionLabel>Education</SectionLabel>
                <div className="space-y-3">
                  {parsedData.parsed.education.map((e, i) => (
                    <div key={i} className="border-l-2 border-indigo-500/20 pl-4 space-y-0.5">
                      {e.degree && <p className="text-sm font-medium text-white/80">{e.degree}</p>}
                      {e.institution && <p className="text-xs text-white/40">{e.institution}</p>}
                      {e.years.length > 0 && <p className="text-xs text-white/25">{e.years.join(" – ")}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Projects */}
            {parsedData.parsed.projects.length > 0 && (
              <div>
                <SectionLabel>Projects ({parsedData.parsed.projects.length})</SectionLabel>
                <div className="space-y-4">
                  {parsedData.parsed.projects.map((p, i) => (
                    <div key={i} className="border-l-2 border-emerald-500/20 pl-4 space-y-2">
                      <p className="text-sm font-semibold text-white/80">{p.name}</p>
                      {p.description && (
                        <p className="text-xs text-white/35 line-clamp-2 leading-relaxed">{p.description}</p>
                      )}
                      {p.tech.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {p.tech.map((t) => <TechChip key={t} label={t} />)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Certifications */}
            {parsedData.parsed.certifications.length > 0 && (
              <div>
                <SectionLabel>Certifications</SectionLabel>
                <ul className="space-y-1.5">
                  {parsedData.parsed.certifications.map((c, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-white/50">
                      <span className="text-violet-400/50 mt-0.5">•</span>{c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Raw text */}
            {showRaw && (
              <div>
                <SectionLabel>Raw text (first 800 chars)</SectionLabel>
                <pre className="text-xs bg-white/[0.03] border border-white/5 p-4 rounded-xl whitespace-pre-wrap font-mono leading-relaxed overflow-auto max-h-60 text-white/35">
                  {parsedData.raw_text_preview}
                </pre>
              </div>
            )}

            <p className="text-xs text-white/20">Upload again to re-parse if anything looks wrong.</p>
          </div>
        </Panel>
      )}

      {/* Gmail Integration */}
      <Panel title="Gmail Integration">
        <div className="space-y-4">
          <p className="text-xs text-white/40 leading-relaxed">
            Connect your Gmail so JobPilot can automatically scan for emails from companies you've applied to — interview invites, offers, rejections — and surface them directly in your applications.
          </p>

          {gmailStatus?.connected ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-sm text-emerald-400 font-medium">Gmail connected</span>
                {gmailStatus.gmail_last_sync && (
                  <span className="text-xs text-white/25 ml-auto">
                    Last synced {new Date(gmailStatus.gmail_last_sync).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    try {
                      const r = await gmailSync.mutateAsync();
                      toast.success(`Sync done — ${r.emails_found} emails found`);
                    } catch {
                      toast.error("Sync failed");
                    }
                  }}
                  disabled={gmailSync.isPending}
                  className="text-xs px-3 py-2 rounded-lg bg-violet-500/10 text-violet-300 border border-violet-500/20 hover:bg-violet-500/20 transition-all disabled:opacity-50"
                >
                  {gmailSync.isPending ? "Syncing…" : "Sync now"}
                </button>
                <button
                  onClick={async () => {
                    await gmailDisconnect.mutateAsync();
                    toast.success("Gmail disconnected");
                    fetchMe();
                  }}
                  disabled={gmailDisconnect.isPending}
                  className="text-xs px-3 py-2 rounded-lg bg-white/5 text-white/40 border border-white/[0.06] hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={async () => {
                try {
                  const { url } = await gmailAuthUrl.mutateAsync();
                  window.location.href = url;
                } catch (err: any) {
                  toast.error(err?.response?.data?.detail ?? "Gmail not configured");
                }
              }}
              disabled={gmailAuthUrl.isPending}
              className="flex items-center gap-2 text-sm px-4 py-2.5 rounded-xl bg-white/5 border border-white/[0.08] text-white/60 hover:bg-white/[0.08] hover:text-white/80 transition-all disabled:opacity-50"
            >
              <svg className="w-4 h-4 text-red-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
              </svg>
              {gmailAuthUrl.isPending ? "Redirecting…" : "Connect Gmail"}
            </button>
          )}

          <p className="text-xs text-white/20">
            Read-only access — JobPilot never sends emails or modifies your inbox.
          </p>
        </div>
      </Panel>

      {/* LinkedIn Integration */}
      <Panel title="LinkedIn Integration">
        <div className="space-y-4">
          <p className="text-xs text-white/40 leading-relaxed">
            Connect LinkedIn to search HR/recruiters at companies and send connection requests with a personalised referral message — directly from the job board.
          </p>

          {/* OAuth status */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {linkedInStatus?.oauth_connected ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-blue-400" />
                  <span className="text-sm text-blue-400 font-medium">OAuth connected</span>
                  {linkedInStatus.name && (
                    <span className="text-xs text-white/30 ml-1">({linkedInStatus.name})</span>
                  )}
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-white/20" />
                  <span className="text-sm text-white/40">OAuth not connected</span>
                </>
              )}
            </div>

            {!linkedInStatus?.oauth_connected && (
              <button
                onClick={async () => {
                  try {
                    await linkedInAuthUrl.mutateAsync();
                  } catch (err: any) {
                    toast.error(err?.response?.data?.detail ?? "LinkedIn OAuth not configured — set LINKEDIN_CLIENT_ID in .env");
                  }
                }}
                disabled={linkedInAuthUrl.isPending}
                className="flex items-center gap-2 text-sm px-4 py-2.5 rounded-xl bg-white/5 border border-white/[0.08] text-white/60 hover:bg-blue-500/10 hover:text-blue-300 hover:border-blue-500/20 transition-all disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-blue-400">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                </svg>
                Connect LinkedIn (OAuth)
              </button>
            )}
          </div>

          {/* Session cookie */}
          <div className="border-t border-white/[0.06] pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {linkedInStatus?.session_connected ? (
                  <>
                    <span className={`w-2 h-2 rounded-full ${cookieStatus === "expired" ? "bg-red-400" : cookieStatus === "valid" ? "bg-emerald-400" : "bg-emerald-400"}`} />
                    <span className={`text-sm font-medium ${cookieStatus === "expired" ? "text-red-400" : "text-emerald-400"}`}>
                      {cookieStatus === "expired" ? "Cookie expired — paste new li_at below" : "Session active"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span className="text-sm text-amber-400 font-medium">Session not set</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                {linkedInStatus?.session_connected && (
                  <button
                    onClick={async () => {
                      setCookieStatus("checking");
                      try {
                        const { data } = await api.get("/linkedin/test-cookie");
                        setCookieStatus(data.valid ? "valid" : "expired");
                        if (data.valid) toast.success("Cookie valid");
                        else toast.error("Cookie expired — paste a fresh li_at");
                      } catch {
                        setCookieStatus("expired");
                        toast.error("Cookie check failed");
                      }
                    }}
                    disabled={cookieStatus === "checking"}
                    className="text-xs px-2.5 py-1 rounded-lg bg-white/5 border border-white/[0.07] text-white/40 hover:text-white/70 hover:bg-white/10 transition-all disabled:opacity-50"
                  >
                    {cookieStatus === "checking" ? "Checking…" : "Test cookie"}
                  </button>
                )}
                <button
                  onClick={() => setShowLiAtInput(v => !v)}
                  className="text-xs text-white/40 hover:text-white/60 transition-colors"
                >
                  {showLiAtInput ? "Cancel" : linkedInStatus?.session_connected ? "Update →" : "Add cookie →"}
                </button>
              </div>
            </div>

            {showLiAtInput && (
              <div className="space-y-2">
                <p className="text-xs text-white/30 leading-relaxed">
                  Open LinkedIn in browser → F12 → Application tab → Cookies → <code className="bg-white/5 px-1 rounded text-white/50">linkedin.com</code> → copy value of <code className="bg-white/5 px-1 rounded text-white/50">li_at</code>
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={liAtInput}
                    onChange={e => setLiAtInput(e.target.value)}
                    placeholder="Paste li_at cookie value…"
                    className="flex-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white/80 placeholder-white/20 focus:outline-none focus:border-blue-500/40 text-xs transition-all"
                  />
                  <button
                    onClick={async () => {
                      if (!liAtInput.trim()) return;
                      try {
                        await linkedInSaveSession.mutateAsync(liAtInput.trim());
                        toast.success("LinkedIn session saved");
                        setLiAtInput("");
                        setShowLiAtInput(false);
                        setCookieStatus("unchecked");
                        fetchMe();
                      } catch (err: any) {
                        toast.error(err?.response?.data?.detail ?? "Failed to save cookie");
                      }
                    }}
                    disabled={linkedInSaveSession.isPending || !liAtInput.trim()}
                    className="text-xs px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium transition-all disabled:opacity-50"
                  >
                    {linkedInSaveSession.isPending ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            )}

            {linkedInStatus?.session_connected && (
              <button
                onClick={async () => {
                  await linkedInDisconnect.mutateAsync();
                  toast.success("LinkedIn disconnected");
                  setCookieStatus("unchecked");
                  fetchMe();
                }}
                disabled={linkedInDisconnect.isPending}
                className="text-xs px-3 py-2 rounded-lg bg-white/5 text-white/40 border border-white/[0.06] hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all"
              >
                Disconnect LinkedIn
              </button>
            )}
          </div>

          <p className="text-xs text-white/20">
            The <code className="text-white/30">li_at</code> cookie is your browser session — never shared. Used locally to send connection requests via automated browser.
          </p>

          {/* Connection note template */}
          <div className="mt-5 pt-5 border-t border-white/[0.05]">
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-sm font-medium text-white/70">Connection note template</p>
                <p className="text-xs text-white/30 mt-0.5">
                  Sent with every connection request. Variables: <code className="text-violet-400/60">{"{name}"}</code> <code className="text-violet-400/60">{"{company}"}</code> <code className="text-violet-400/60">{"{role}"}</code> <code className="text-violet-400/60">{"{sender}"}</code>
                </p>
              </div>
              <span className={`text-[10px] font-mono ${noteTemplate.length > 300 ? "text-red-400" : "text-white/20"}`}>
                {noteTemplate.length}/300
              </span>
            </div>
            <textarea
              rows={4}
              maxLength={300}
              className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-3 py-2.5 text-sm text-white/70 placeholder-white/20 focus:outline-none focus:border-violet-500/40 resize-none"
              placeholder={`Hi {name}! I'm {sender}. I'm exploring {role} opportunities at {company} and would love to connect. Would you be open to referring me? Thanks!`}
              value={noteTemplate}
              onChange={(e) => setNoteTemplate(e.target.value)}
            />
            <button
              onClick={async () => {
                try {
                  await api.patch("/auth/profile", { linkedin_note_template: noteTemplate || null });
                  await fetchMe();
                  toast.success("Note template saved");
                } catch {
                  toast.error("Failed to save template");
                }
              }}
              className="mt-2 px-4 py-1.5 rounded-lg bg-violet-600/70 hover:bg-violet-600 text-white text-xs font-semibold transition-colors"
            >
              Save template
            </button>
          </div>
        </div>
      </Panel>

      {/* Account info */}
      <div className="px-1 space-y-1">
        <p className="text-xs text-white/20"><span className="text-white/30">Email:</span> {user?.email}</p>
        <p className="text-xs text-white/20">
          <span className="text-white/30">Member since:</span>{" "}
          {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
        </p>
      </div>
    </div>
  );
}
