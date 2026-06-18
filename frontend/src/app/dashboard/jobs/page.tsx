"use client";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useJobs } from "@/hooks/useJobs";
import {
  useCreateApplication,
  useAutoApply,
  useCancelAutoApply,
  useApplicationScreenshots,
  type AutoApplyResult,
} from "@/hooks/useApplications";
import { api } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Job, PaginatedResponse, Application } from "@/types";

// ── Filter options ────────────────────────────────────────────────────────
const JOB_TYPES = [
  { value: "", label: "Job type" },
  { value: "fulltime", label: "Full-time" },
  { value: "parttime", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
];

const EXPERIENCE_RANGES = [
  { value: "", label: "Experience" },
  { value: "0-1 years experience", label: "0–1 yr" },
  { value: "1-3 years experience", label: "1–3 yrs" },
  { value: "3-5 years experience", label: "3–5 yrs" },
  { value: "5-10 years experience", label: "5–10 yrs" },
  { value: "10+ years experience", label: "10+ yrs" },
];

const DATE_POSTED = [
  { value: 0, label: "Any time" },
  { value: 24, label: "Last 24 hrs" },
  { value: 72, label: "Last 3 days" },
  { value: 168, label: "Last 7 days" },
  { value: 720, label: "Last 30 days" },
];

// ── Authenticated image hook ──────────────────────────────────────────────
function useAuthImage(url: string | null): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const prevUrl = useRef<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    api.get(url, { responseType: "blob" }).then(({ data }) => {
      if (cancelled) return;
      const blob = URL.createObjectURL(data);
      setBlobUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return blob; });
      prevUrl.current = blob;
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [url]);

  return blobUrl;
}

// ── Missing fields dialog ─────────────────────────────────────────────────
function MissingFieldsDialog({
  fields,
  onConfirm,
  onClose,
}: {
  fields: { field: string; label: string }[];
  onConfirm: (values: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>({});
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Info needed to auto-apply</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          These fields weren't found in your profile or resume:
        </p>
        <div className="space-y-3">
          {fields.map((f) => (
            <div key={f.field} className="space-y-1">
              <label className="text-sm font-medium">{f.label}</label>
              <Input
                value={vals[f.field] ?? ""}
                onChange={(e) => setVals((p) => ({ ...p, [f.field]: e.target.value }))}
                placeholder={f.label}
              />
            </div>
          ))}
        </div>
        <DialogFooter showCloseButton>
          <Button
            onClick={() => onConfirm(vals)}
            disabled={fields.some((f) => !vals[f.field]?.trim())}
          >
            Start Auto Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Job Detail Modal ──────────────────────────────────────────────────────
function JobDetailModal({
  job,
  open,
  onClose,
  savedAppId,
  onSaved,
}: {
  job: Job | null;
  open: boolean;
  onClose: () => void;
  savedAppId: string | null;
  onSaved: (appId: string) => void;
}) {
  const createApp = useCreateApplication();
  const autoApply = useAutoApply();
  const cancelApply = useCancelAutoApply();
  const [watchProgress, setWatchProgress] = useState(false);
  const [missingFields, setMissingFields] = useState<{ field: string; label: string }[] | null>(null);

  const { data: appData } = useQuery<Application>({
    queryKey: ["application", savedAppId],
    queryFn: async () => (await api.get(`/applications/${savedAppId}`)).data,
    enabled: !!savedAppId,
    refetchInterval: savedAppId ? 3000 : false,
  });

  const { data: screenshotData } = useApplicationScreenshots(
    watchProgress && savedAppId ? savedAppId : null
  );

  const latestShot = screenshotData?.screenshots?.at(-1) ?? null;
  const shotApiPath = latestShot && savedAppId
    ? `/applications/${savedAppId}/screenshots/${latestShot}`
    : null;
  const shotBlobUrl = useAuthImage(shotApiPath);

  if (!job) return null;

  const salary = job.salary_min && job.salary_max
    ? `${job.salary_currency} ${job.salary_min.toLocaleString()}–${job.salary_max.toLocaleString()}`
    : null;

  const appStatus = appData?.status;
  const isApplied = appStatus === "applied";
  const isApplying = appStatus === "applying";

  const contactEmails = job.raw_data?.contact_emails ?? [];
  const contactPhones = job.raw_data?.contact_phones ?? [];

  const handleSave = async () => {
    try {
      const app: Application = await createApp.mutateAsync({ job_id: job.id });
      onSaved(app.id);
      toast.success("Job saved");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save");
    }
  };

  const startAutoApply = async (extraFields?: Record<string, string>) => {
    if (!savedAppId) { toast.error("Save job first"); return; }
    const result: AutoApplyResult = await autoApply.mutateAsync({
      applicationId: savedAppId,
      extra_fields: extraFields,
    });
    if (result.status === "needs_info") {
      setMissingFields(result.missing_fields);
    } else {
      toast.success("Auto-apply started in background");
    }
  };

  const handleCancel = async () => {
    if (!savedAppId) return;
    try {
      await cancelApply.mutateAsync(savedAppId);
      toast.success("Auto-apply cancelled");
      setWatchProgress(false);
    } catch {
      toast.error("Cancel failed");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold pr-8">{job.title}</DialogTitle>
            <div className="flex flex-wrap gap-2 mt-1">
              <span className="text-muted-foreground font-medium">{job.company}</span>
              {job.location && <Badge variant="outline">{job.location}</Badge>}
              {job.is_remote && <Badge variant="secondary">Remote</Badge>}
              {salary && <Badge variant="outline">{salary}</Badge>}
              <Badge variant="outline" className="capitalize">{job.source}</Badge>
            </div>
          </DialogHeader>

          {/* Status */}
          {appStatus && (
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className={isApplied ? "bg-green-600 text-white" : isApplying ? "bg-blue-600 text-white" : ""}>
                {isApplied ? "✓ Applied" : isApplying ? "⟳ Applying…" : appStatus}
              </Badge>
              {isApplying && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setWatchProgress((v) => !v)}>
                    {watchProgress ? "Hide progress" : "Watch progress"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={handleCancel}
                    disabled={cancelApply.isPending}
                  >
                    Cancel apply
                  </Button>
                </>
              )}
              {appData?.notes && (
                <p className="text-xs text-muted-foreground w-full">{appData.notes.replace(/\[task:[^\]]+\]/, "").trim()}</p>
              )}
            </div>
          )}

          {/* Progress screenshot */}
          {watchProgress && (
            <div className="border rounded overflow-hidden bg-muted">
              {shotBlobUrl
                ? <img src={shotBlobUrl} alt="Browser progress" className="w-full" />
                : <p className="text-xs text-center py-6 text-muted-foreground">Waiting for first screenshot…</p>
              }
            </div>
          )}

          {/* Contact info */}
          {(contactEmails.length > 0 || contactPhones.length > 0) && (
            <div className="bg-muted/50 rounded p-3 space-y-1">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Contact Info</p>
              {contactEmails.map((e) => (
                <a key={e} href={`mailto:${e}`} className="block text-sm text-blue-600 hover:underline">{e}</a>
              ))}
              {contactPhones.map((p) => (
                <span key={p} className="block text-sm">{p}</span>
              ))}
            </div>
          )}

          {/* Skills */}
          {job.skills_required && job.skills_required.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Skills</p>
              <div className="flex flex-wrap gap-1">
                {job.skills_required.map((s) => (
                  <span key={s} className="text-xs bg-muted px-2 py-0.5 rounded-full">{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          {job.description && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Description</p>
              <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-10">{job.description}</p>
            </div>
          )}

          {/* Requirements */}
          {job.requirements && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Requirements</p>
              <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-6">{job.requirements}</p>
            </div>
          )}

          {/* Original link */}
          {job.source_url && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Original Posting</p>
              <a href={job.source_url} target="_blank" rel="noopener noreferrer"
                className="text-sm text-blue-600 underline break-all">
                {job.source_url}
              </a>
            </div>
          )}

          <DialogFooter showCloseButton>
            {job.source_url && (
              <a href={job.source_url} target="_blank" rel="noopener noreferrer">
                <Button variant="outline">View Original</Button>
              </a>
            )}
            {!savedAppId && (
              <Button onClick={handleSave} disabled={createApp.isPending}>
                {createApp.isPending ? "Saving…" : "Save Job"}
              </Button>
            )}
            {savedAppId && !isApplied && !isApplying && (
              <Button
                onClick={() => startAutoApply()}
                disabled={autoApply.isPending}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {autoApply.isPending ? "Checking…" : "Auto Apply"}
              </Button>
            )}
            {isApplied && (
              <span className="text-green-600 font-medium text-sm flex items-center gap-1">✓ Applied</span>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {missingFields && (
        <MissingFieldsDialog
          fields={missingFields}
          onClose={() => setMissingFields(null)}
          onConfirm={async (vals) => {
            setMissingFields(null);
            await startAutoApply(vals);
          }}
        />
      )}
    </>
  );
}

// ── Job Card ──────────────────────────────────────────────────────────────
function JobCard({ job, savedAppId, onClick }: { job: Job; savedAppId: string | null; onClick: () => void }) {
  const salary = job.salary_min && job.salary_max
    ? `${job.salary_currency} ${job.salary_min.toLocaleString()}–${job.salary_max.toLocaleString()}`
    : null;

  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate">{job.title}</p>
            <p className="text-sm text-muted-foreground">{job.company}</p>
          </div>
          {savedAppId && <Badge variant="outline" className="text-xs shrink-0">Saved</Badge>}
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {job.location && <Badge variant="outline">{job.location}</Badge>}
          {job.is_remote && <Badge variant="secondary">Remote</Badge>}
          {salary && <Badge variant="outline">{salary}</Badge>}
          <Badge variant="outline" className="capitalize">{job.source}</Badge>
        </div>
        {job.skills_required && job.skills_required.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {job.skills_required.slice(0, 4).map((s) => (
              <span key={s} className="text-xs bg-muted px-1.5 py-0.5 rounded">{s}</span>
            ))}
          </div>
        )}
        {job.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">{job.description}</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────
export default function JobsPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [jobType, setJobType] = useState("");
  const [experienceRange, setExperienceRange] = useState("");
  const [isRemote, setIsRemote] = useState<boolean | null>(null);
  const [hoursOld, setHoursOld] = useState(0);
  const [activeSearch, setActiveSearch] = useState("");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [savedApps, setSavedApps] = useState<Record<string, string>>({});

  const { data, isLoading: listLoading } = useJobs({ q: activeSearch || undefined, limit: 100 });

  const scrape = useMutation<PaginatedResponse<Job>, Error, void>({
    mutationFn: async () => {
      const { data } = await api.post("/jobs/scrape", {
        query: query.trim(),
        location: location.trim() || undefined,
        results_wanted: 20,
        is_remote: isRemote ?? undefined,
        job_type: jobType || undefined,
        experience_level: experienceRange || undefined,
        hours_old: hoursOld || undefined,
      });
      return data;
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      toast.success(`Found ${result.total} jobs`);
      setActiveSearch(query.trim());
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Scrape failed");
    },
  });

  const handleSearch = () => {
    if (!query.trim()) return;
    scrape.mutate();
  };

  const isBusy = scrape.isPending || listLoading;

  const selectClass = "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Job Board</h2>

      {/* Search row */}
      <div className="flex flex-wrap gap-2">
        <Input
          placeholder="Job title or role…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="w-52"
        />
        <Input
          placeholder="Location (optional)"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="w-44"
        />
        <Button onClick={handleSearch} disabled={isBusy || !query.trim()}>
          {scrape.isPending ? "Scraping…" : "Search"}
        </Button>
        {activeSearch && (
          <Button variant="ghost" onClick={() => { setActiveSearch(""); setQuery(""); setLocation(""); }}>
            Clear
          </Button>
        )}
      </div>

      {/* Filter row */}
      <div className="flex flex-wrap gap-2">
        <select value={jobType} onChange={(e) => setJobType(e.target.value)} className={selectClass}>
          {JOB_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>

        <select value={experienceRange} onChange={(e) => setExperienceRange(e.target.value)} className={selectClass}>
          {EXPERIENCE_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>

        <select
          value={isRemote === null ? "" : isRemote ? "remote" : "onsite"}
          onChange={(e) => setIsRemote(e.target.value === "" ? null : e.target.value === "remote")}
          className={selectClass}
        >
          <option value="">Workplace</option>
          <option value="remote">Remote</option>
          <option value="onsite">On-site / Hybrid</option>
        </select>

        <select
          value={hoursOld}
          onChange={(e) => setHoursOld(Number(e.target.value))}
          className={selectClass}
        >
          {DATE_POSTED.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </div>

      {scrape.isPending && (
        <p className="text-sm text-muted-foreground animate-pulse">
          Scraping LinkedIn, Indeed, Glassdoor, ZipRecruiter for "{query}"…
        </p>
      )}

      {!isBusy && activeSearch && data?.items.length === 0 && (
        <p className="text-muted-foreground text-sm">No jobs found for "{activeSearch}".</p>
      )}

      {!activeSearch && !isBusy && (
        <p className="text-muted-foreground text-sm">
          Type a job role and click Search to find jobs across LinkedIn, Indeed, Glassdoor &amp; ZipRecruiter.
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {data?.items.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            savedAppId={savedApps[job.id] ?? null}
            onClick={() => setSelectedJob(job)}
          />
        ))}
      </div>

      {data && data.total > 0 && (
        <p className="text-xs text-muted-foreground">{data.total} jobs found</p>
      )}

      <JobDetailModal
        job={selectedJob}
        open={!!selectedJob}
        onClose={() => setSelectedJob(null)}
        savedAppId={selectedJob ? (savedApps[selectedJob.id] ?? null) : null}
        onSaved={(appId) => {
          if (selectedJob) setSavedApps((prev) => ({ ...prev, [selectedJob.id]: appId }));
        }}
      />
    </div>
  );
}
