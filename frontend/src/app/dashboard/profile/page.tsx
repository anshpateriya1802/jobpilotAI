"use client";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function ProfilePage() {
  const { user, fetchMe } = useAuthStore();
  const [saving, setSaving] = useState(false);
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
    parsed: {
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
      toast.error(err?.response?.data?.detail || err?.response?.data?.message || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const uploadResume = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      // Don't set Content-Type manually — axios auto-sets multipart/form-data with boundary
      const { data } = await api.post("/auth/resume", fd, {
        headers: { "Content-Type": undefined },
      });
      return data;
    },
    onSuccess: async () => {
      await fetchMe();
      setResumeFile(null);
      if (fileRef.current) fileRef.current.value = "";
      refetchParsed();
      toast.success("Resume uploaded and parsed successfully");
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Upload failed"),
  });

  return (
    <div className="max-w-xl space-y-6">
      <h2 className="text-2xl font-bold">Profile</h2>
      <p className="text-sm text-muted-foreground">
        Complete your profile to enable Auto Apply. Phone number is required.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Basic Info</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Full name</Label>
                <Input value={form.full_name} onChange={setField("full_name")} />
              </div>
              <div className="space-y-1">
                <Label>Phone *</Label>
                <Input value={form.phone} onChange={setField("phone")} placeholder="+1 555 000 0000" />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Headline</Label>
              <Input value={form.headline} onChange={setField("headline")} placeholder="Senior Frontend Engineer" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Location</Label>
                <Input value={form.location} onChange={setField("location")} placeholder="San Francisco, CA" />
              </div>
              <div className="space-y-1">
                <Label>Years of experience</Label>
                <Input
                  type="number"
                  min="0"
                  max="50"
                  value={form.years_of_experience}
                  onChange={setField("years_of_experience")}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>LinkedIn URL</Label>
              <Input
                value={form.linkedin_url}
                onChange={setField("linkedin_url")}
                placeholder="https://linkedin.com/in/yourprofile"
              />
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Resume</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {user?.has_resume && (
            <div className="flex items-center gap-3 p-3 bg-green-50 dark:bg-green-950 rounded border border-green-200 dark:border-green-800">
              <span className="text-green-600 text-xl">✓</span>
              <div className="flex-1">
                <p className="text-sm font-medium text-green-800 dark:text-green-200">Resume uploaded</p>
                <p className="text-xs text-green-600 dark:text-green-400">
                  Parsed and ready for auto-apply
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label>{user?.has_resume ? "Replace resume" : "Upload resume"}</Label>
            <p className="text-xs text-muted-foreground">
              PDF or DOCX — parsed automatically to fill application forms.
            </p>
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.doc"
                onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                Choose file
              </Button>
              {resumeFile && (
                <span className="text-sm text-muted-foreground truncate max-w-[200px]">
                  {resumeFile.name}
                </span>
              )}
            </div>
            {resumeFile && (
              <Button
                type="button"
                onClick={() => uploadResume.mutate(resumeFile)}
                disabled={uploadResume.isPending}
              >
                {uploadResume.isPending ? "Uploading…" : "Upload Resume"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Parsed resume data */}
      {user?.has_resume && parsedData && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center justify-between">
              <span>Extracted from Resume</span>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="text-xs text-muted-foreground underline font-normal"
              >
                {showRaw ? "Hide raw text" : "Show raw text"}
              </button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">

            {/* Contact */}
            <div>
              <SectionLabel>Contact Info</SectionLabel>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <Row label="Name" value={parsedData.parsed.name} />
                <Row label="Years exp." value={parsedData.parsed.years_of_experience != null ? String(parsedData.parsed.years_of_experience) : null} />
                <Row label="Emails" value={parsedData.parsed.emails.join(", ") || null} />
                <Row label="Phones" value={parsedData.parsed.phones.join(", ") || null} />
                <Row label="LinkedIn" value={parsedData.parsed.linkedin} />
                <Row label="GitHub" value={parsedData.parsed.github} />
              </div>
            </div>

            {/* Summary */}
            {parsedData.parsed.summary && (
              <div>
                <SectionLabel>Summary</SectionLabel>
                <p className="text-sm text-muted-foreground whitespace-pre-line">{parsedData.parsed.summary}</p>
              </div>
            )}

            {/* Skills */}
            {parsedData.parsed.skills.length > 0 && (
              <div>
                <SectionLabel>Skills ({parsedData.parsed.skills.length} detected)</SectionLabel>
                <div className="flex flex-wrap gap-1">
                  {parsedData.parsed.skills.map((s) => (
                    <span key={s} className="text-xs bg-muted px-2 py-0.5 rounded-full">{s}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Experience */}
            {parsedData.parsed.experience.length > 0 && (
              <div>
                <SectionLabel>Work Experience ({parsedData.parsed.experience.length})</SectionLabel>
                <div className="space-y-3">
                  {parsedData.parsed.experience.map((e, i) => (
                    <div key={i} className="border-l-2 border-muted pl-3 space-y-0.5">
                      <p className="text-sm font-medium">{e.title}</p>
                      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                        {e.company && <span>{e.company}</span>}
                        {e.dates && <span className="text-muted-foreground/70">{e.dates}</span>}
                      </div>
                      {e.description && (
                        <p className="text-xs text-muted-foreground line-clamp-3">{e.description}</p>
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
                <div className="space-y-2">
                  {parsedData.parsed.education.map((e, i) => (
                    <div key={i} className="border-l-2 border-muted pl-3 space-y-0.5">
                      {e.degree && <p className="text-sm font-medium">{e.degree}</p>}
                      {e.institution && <p className="text-xs text-muted-foreground">{e.institution}</p>}
                      {e.years.length > 0 && (
                        <p className="text-xs text-muted-foreground/70">{e.years.join(" – ")}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Projects */}
            {parsedData.parsed.projects.length > 0 && (
              <div>
                <SectionLabel>Projects ({parsedData.parsed.projects.length})</SectionLabel>
                <div className="space-y-3">
                  {parsedData.parsed.projects.map((p, i) => (
                    <div key={i} className="border-l-2 border-muted pl-3 space-y-1">
                      <p className="text-sm font-medium">{p.name}</p>
                      {p.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{p.description}</p>
                      )}
                      {p.tech.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {p.tech.map((t) => (
                            <span key={t} className="text-xs bg-muted px-1.5 py-0.5 rounded">{t}</span>
                          ))}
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
                <ul className="space-y-1">
                  {parsedData.parsed.certifications.map((c, i) => (
                    <li key={i} className="text-sm text-muted-foreground flex gap-2">
                      <span className="text-muted-foreground/50">•</span>{c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Raw text */}
            {showRaw && (
              <div>
                <SectionLabel>Raw text preview (first 800 chars)</SectionLabel>
                <pre className="text-xs bg-muted p-3 rounded whitespace-pre-wrap font-mono leading-relaxed overflow-auto max-h-60">
                  {parsedData.raw_text_preview}
                </pre>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Upload again to re-parse if anything looks wrong.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="text-xs text-muted-foreground space-y-1">
        <p><strong>Email:</strong> {user?.email}</p>
        <p><strong>Account created:</strong> {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}</p>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={value ? "text-sm font-medium" : "text-sm text-muted-foreground italic"}>
        {value ?? "Not found"}
      </p>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
      {children}
    </p>
  );
}
