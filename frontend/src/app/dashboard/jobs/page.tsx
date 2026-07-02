"use client";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useJobs } from "@/hooks/useJobs";
import { useAuthStore } from "@/store/auth";
import {
  useCreateApplication,
  useUpdateApplication,
  useAutoApply,
  useCancelAutoApply,
  useSimulateAutoApply,
  type AutoApplyResult,
} from "@/hooks/useApplications";
import { SimProgress } from "@/components/SimProgress";
import { useCustomSites, useAddCustomSite, useRemoveCustomSite } from "@/hooks/useCustomSites";
import { useSavedSearches, useSaveSearch, useDeleteSavedSearch, useRunSavedSearch, type SavedSearch } from "@/hooks/useSavedSearches";
import { useSearchSuggestions, type SearchSuggestions } from "@/hooks/useSearchSuggestions";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { CustomJobSite } from "@/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Job, PaginatedResponse, Application } from "@/types";
import type { ApplicationStatus, LinkedInPerson } from "@/types";
import { useLinkedInStatus, useSearchPeople, useGenerateMessage, useSendInvite } from "@/hooks/useLinkedIn";

const NEXT_STATUS: Partial<Record<ApplicationStatus, ApplicationStatus>> = {
  saved: "applying",
  applying: "applied",
  applied: "screening",
  screening: "interview",
  interview: "offer",
};

const PREV_STATUS: Partial<Record<ApplicationStatus, ApplicationStatus>> = {
  applying: "saved",
  applied: "applying",
  screening: "applied",
  interview: "screening",
  offer: "interview",
};

// ── Platform definitions ──────────────────────────────────────────────────
const PLATFORMS = [
  { key: "linkedin",      label: "LinkedIn",      color: "bg-blue-500/10 text-blue-300 border-blue-500/25" },
  { key: "indeed",        label: "Indeed",        color: "bg-violet-500/10 text-violet-300 border-violet-500/25" },
  { key: "glassdoor",     label: "Glassdoor",     color: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25" },
  { key: "zip_recruiter", label: "ZipRecruiter",  color: "bg-orange-500/10 text-orange-300 border-orange-500/25" },
  { key: "naukri",        label: "Naukri",        color: "bg-pink-500/10 text-pink-300 border-pink-500/25" },
  { key: "internshala",   label: "Internshala",   color: "bg-teal-500/10 text-teal-300 border-teal-500/25" },
] as const;

function jobSourceLabel(job: Job): string {
  if (job.source && job.source !== "other") {
    return job.source.replace(/_/g, " ");
  }
  const from = job.raw_data?.scraped_from as string | undefined;
  if (from) return from.replace(/_/g, " ");
  return "other";
}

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
  { value: "0-2 years experience", label: "0–2 yrs" },
  { value: "2-4 years experience", label: "2–4 yrs" },
  { value: "4-8 years experience", label: "4–8 yrs" },
  { value: "8+ years experience", label: "8+ yrs" },
];

const DATE_POSTED = [
  { value: 0, label: "Any time" },
  { value: 24, label: "Last 24 hrs" },
  { value: 72, label: "Last 3 days" },
  { value: 168, label: "Last 7 days" },
  { value: 720, label: "Last 30 days" },
];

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
// ── Keyword Highlighter ────────────────────────────────────────────────────
function HighlightedText({ text, keywords }: { text: string; keywords: string[] }) {
  if (!keywords.length || !text) return <span className="text-sm text-muted-foreground whitespace-pre-line">{text}</span>;
  const pattern = new RegExp(`\\b(${keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  const parts = text.split(pattern);
  return (
    <span className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
      {parts.map((part, i) =>
        pattern.test(part) ? (
          <mark key={i} className="bg-violet-500/20 text-violet-200 rounded px-0.5">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </span>
  );
}

// ── Similar Jobs Panel ────────────────────────────────────────────────────
function SimilarJobsPanel({ jobId, onJobClick }: { jobId: string; onJobClick: () => void }) {
  const { data, isLoading } = useQuery<{ items: Job[]; total: number }>({
    queryKey: ["similar-jobs", jobId],
    queryFn: () => api.get(`/jobs/${jobId}/similar?limit=4`).then((r) => r.data),
    enabled: !!jobId,
    staleTime: 60_000,
  });

  const similar = data?.items ?? [];
  if (isLoading || similar.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Similar Jobs in DB</p>
      <div className="space-y-1.5">
        {similar.map((j) => (
          <a
            key={j.id}
            href={j.source_url || "#"}
            target={j.source_url ? "_blank" : undefined}
            rel="noopener noreferrer"
            className="flex items-center gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.05] hover:border-white/[0.10] hover:bg-white/[0.05] transition-all group"
          >
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500/15 to-indigo-500/15 flex items-center justify-center text-white/30 text-xs font-bold shrink-0">
              {(j.company?.[0] ?? "?").toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-white/70 truncate group-hover:text-white/90">{j.title}</p>
              <p className="text-[10px] text-white/30 truncate">{j.company} {j.location && `· ${j.location}`}</p>
            </div>
            {j.salary_min && (
              <span className="text-[10px] text-emerald-400/60 shrink-0">{j.salary_currency} {j.salary_min.toLocaleString()}+</span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}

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
  const { user } = useAuthStore();
  const createApp = useCreateApplication();
  const updateApp = useUpdateApplication();
  const autoApply = useAutoApply();
  const simulateApply = useSimulateAutoApply();
  const cancelApply = useCancelAutoApply();
  const [missingFields, setMissingFields] = useState<{ field: string; label: string }[] | null>(null);

  // Skills from user's resume + job requirements to highlight in description
  const highlightKeywords: string[] = job
    ? [...(job.skills_required ?? []), ...(user?.target_roles ?? [])].filter(Boolean)
    : [];

  // LinkedIn
  const { data: linkedInStatus } = useLinkedInStatus();
  const [showHrPanel, setShowHrPanel] = useState(false);
  const [hrSearchEnabled, setHrSearchEnabled] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState<LinkedInPerson | null>(null);
  const [inviteMessage, setInviteMessage] = useState("");
  const generateMsg = useGenerateMessage();
  const sendInvite = useSendInvite();
  const { data: hrData, isLoading: hrLoading } = useSearchPeople(job?.company ?? "", hrSearchEnabled && showHrPanel);

  const { data: appData } = useQuery<Application>({
    queryKey: ["application", savedAppId],
    queryFn: async () => (await api.get(`/applications/${savedAppId}`)).data,
    enabled: !!savedAppId,
    refetchInterval: savedAppId ? 2000 : false,
    staleTime: 0,
  });

  if (!job) return null;

  const salary = job.salary_min && job.salary_max
    ? `${job.salary_currency} ${job.salary_min.toLocaleString()}–${job.salary_max.toLocaleString()}`
    : null;

  const appStatus = appData?.status;
  const isApplied = appStatus === "applied";
  const isApplying = appStatus === "applying";
  const showSim = (isApplying || isApplied) && !!savedAppId;
  const next = appStatus ? NEXT_STATUS[appStatus] : undefined;
  const prev = appStatus ? PREV_STATUS[appStatus] : undefined;
  const isOffer = appStatus === "offer";
  const isTerminal = appStatus === "rejected" || appStatus === "withdrawn";
  const emailThreads = appData?.email_threads ?? [];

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
    } catch {
      toast.error("Cancel failed");
    }
  };

  const handleAdvance = async () => {
    if (!savedAppId || !next) return;
    await updateApp.mutateAsync({ id: savedAppId, status: next });
    toast.success(`Moved to ${next}`);
  };

  const handleGoBack = async () => {
    if (!savedAppId || !prev) return;
    await updateApp.mutateAsync({ id: savedAppId, status: prev });
    toast.success(`Moved back to ${prev}`);
  };

  const handleReject = async () => {
    if (!savedAppId) return;
    await updateApp.mutateAsync({ id: savedAppId, status: "rejected" });
    toast.success("Offer rejected");
  };

  const handleWithdraw = async () => {
    if (!savedAppId) return;
    await updateApp.mutateAsync({ id: savedAppId, status: "withdrawn" });
    toast.success("Application withdrawn");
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
              <Badge variant="outline" className="capitalize">{jobSourceLabel(job)}</Badge>
            </div>
          </DialogHeader>

          {/* Status */}
          {appStatus && (
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className={isApplied ? "bg-emerald-600 text-white" : isApplying ? "bg-blue-600 text-white" : ""}>
                {isApplied ? "✓ Applied" : isApplying ? "⟳ Applying…" : appStatus}
              </Badge>
              {isApplying && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={handleCancel}
                  disabled={cancelApply.isPending}
                >
                  Cancel apply
                </Button>
              )}
            </div>
          )}

          {/* Simulation progress — auto-shows when applying or applied */}
          {showSim && (
            <SimProgress
              applicationId={savedAppId!}
              isActive={isApplying}
              notes={appData?.notes}
            />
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
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                Description
                {highlightKeywords.length > 0 && <span className="ml-2 text-[10px] text-violet-400/50 normal-case font-normal">skills highlighted</span>}
              </p>
              <div className="line-clamp-10">
                <HighlightedText text={job.description} keywords={highlightKeywords} />
              </div>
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
                className="inline-flex items-center gap-1.5 text-sm text-blue-400 hover:text-blue-300 underline underline-offset-2 break-all">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                View on <span className="capitalize font-medium">{jobSourceLabel(job)}</span>
              </a>
            </div>
          )}

          {/* Similar Jobs */}
          <SimilarJobsPanel jobId={job.id} onJobClick={onClose} />

          {/* Gmail email threads */}
          {emailThreads.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 text-red-400" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
                Emails from company ({emailThreads.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {emailThreads.map((t: any) => (
                  <a key={t.id} href={t.gmail_url} target="_blank" rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] hover:border-white/[0.12] transition-all group">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-medium text-white/70 group-hover:text-white/90 truncate">{t.subject}</p>
                      <span className="text-xs text-white/25 shrink-0">{new Date(t.date).toLocaleDateString()}</span>
                    </div>
                    <p className="text-xs text-white/30 truncate mt-0.5">{t.from_}</p>
                    <p className="text-xs text-white/25 line-clamp-1 mt-0.5">{t.snippet}</p>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* LinkedIn HR / Connect panel */}
          <div className="border border-white/[0.06] rounded-xl overflow-hidden">
            <button
              onClick={() => {
                setShowHrPanel(v => !v);
                if (!showHrPanel) setHrSearchEnabled(true);
              }}
              className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/[0.03] transition-all text-left"
            >
              <div className="flex items-center gap-2.5">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-blue-400">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                </svg>
                <span className="text-sm font-medium text-white/70">
                  Find HR &amp; Send Connection Request
                </span>
                {!linkedInStatus?.session_connected && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    Session needed
                  </span>
                )}
              </div>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`text-white/30 transition-transform ${showHrPanel ? "rotate-180" : ""}`}>
                <path d="M6 9l6 6 6-6"/>
              </svg>
            </button>

            {showHrPanel && (
              <div className="border-t border-white/[0.06] p-4 space-y-4">
                {!linkedInStatus?.session_connected ? (
                  <p className="text-xs text-amber-400/80">
                    Add your LinkedIn <code className="bg-white/5 px-1 rounded">li_at</code> session cookie in{" "}
                    <a href="/dashboard/profile" className="underline hover:text-amber-300">Profile → LinkedIn</a> to enable invite sending.
                  </p>
                ) : (
                  <>
                    {/* People list */}
                    {hrLoading && (
                      <div className="flex items-center gap-2 text-xs text-white/40">
                        <span className="w-3 h-3 border border-white/20 border-t-white/60 rounded-full animate-spin" />
                        Searching LinkedIn for HR at {job.company}…
                      </div>
                    )}
                    {!hrLoading && hrData && hrData.people.length === 0 && (
                      <p className="text-xs text-white/30">No HR/recruiters found on LinkedIn for {job.company}.</p>
                    )}
                    {!hrLoading && hrData && hrData.people.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs text-white/30 font-medium">{hrData.total} people found — click to select</p>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {hrData.people.map((person) => (
                            <button
                              key={person.profile_url}
                              onClick={async () => {
                                setSelectedPerson(person);
                                const result = await generateMsg.mutateAsync({
                                  recipient_name: person.name,
                                  company: job.company,
                                  role: job.title,
                                });
                                setInviteMessage(result.message);
                              }}
                              className={`w-full text-left p-3 rounded-lg border transition-all ${
                                selectedPerson?.profile_url === person.profile_url
                                  ? "bg-blue-500/10 border-blue-500/30 text-white"
                                  : "bg-white/[0.02] border-white/[0.05] text-white/60 hover:bg-white/[0.05] hover:border-white/[0.1]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{person.name}</p>
                                  <p className="text-[11px] text-white/40 truncate">{person.title}</p>
                                </div>
                                <a
                                  href={person.profile_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={e => e.stopPropagation()}
                                  className="shrink-0 text-[10px] text-blue-400/60 hover:text-blue-300 transition-colors"
                                >
                                  View ↗
                                </a>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Message editor */}
                    {selectedPerson && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-white/40 font-medium">Connection message to {selectedPerson.name.split(" ")[0]}</p>
                          <span className={`text-[10px] tabular-nums ${inviteMessage.length > 280 ? "text-red-400" : "text-white/25"}`}>
                            {inviteMessage.length}/300
                          </span>
                        </div>
                        <textarea
                          value={inviteMessage}
                          onChange={e => setInviteMessage(e.target.value.slice(0, 300))}
                          rows={5}
                          className="w-full px-3 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white/80 text-xs placeholder-white/20 focus:outline-none focus:border-blue-500/40 resize-none transition-all"
                        />
                        <button
                          onClick={async () => {
                            if (!selectedPerson) return;
                            try {
                              await sendInvite.mutateAsync({
                                profile_url: selectedPerson.profile_url,
                                message: inviteMessage,
                                recipient_name: selectedPerson.name,
                              });
                              toast.success(`Connection request sent to ${selectedPerson.name}`);
                              setSelectedPerson(null);
                              setInviteMessage("");
                            } catch (err: any) {
                              toast.error(err?.response?.data?.detail ?? "Failed to send invite");
                            }
                          }}
                          disabled={sendInvite.isPending || !inviteMessage.trim() || inviteMessage.length > 300}
                          className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {sendInvite.isPending ? (
                            <><span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" /> Sending…</>
                          ) : (
                            <>Send Connection Request to {selectedPerson.name.split(" ")[0]}</>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <DialogFooter showCloseButton>
            {job.source_url && (
              <a href={job.source_url} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" className="capitalize">View on {jobSourceLabel(job)}</Button>
              </a>
            )}
            {!savedAppId && (
              <Button onClick={handleSave} disabled={createApp.isPending}>
                {createApp.isPending ? "Saving…" : "Save Job"}
              </Button>
            )}
            {/* Bidirectional status navigation */}
            {savedAppId && prev && !isApplying && (
              <Button size="sm" variant="ghost" onClick={handleGoBack} disabled={updateApp.isPending}
                className="text-white/40 hover:text-white/70">
                ← {prev}
              </Button>
            )}
            {savedAppId && next && (
              <Button size="sm" variant="outline" onClick={handleAdvance} disabled={updateApp.isPending}>
                → {next}
              </Button>
            )}
            {/* Reject offer */}
            {savedAppId && isOffer && (
              <Button size="sm" variant="ghost" onClick={handleReject} disabled={updateApp.isPending}
                className="text-red-400 hover:bg-red-500/10 hover:text-red-300">
                Reject Offer
              </Button>
            )}
            {/* Withdraw */}
            {savedAppId && !isTerminal && !isApplying && (
              <Button size="sm" variant="ghost" onClick={handleWithdraw} disabled={updateApp.isPending}
                className="text-white/25 hover:text-white/50">
                Withdraw
              </Button>
            )}
            {savedAppId && !isApplied && !isApplying && !isTerminal && (
              <>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await simulateApply.mutateAsync(savedAppId);
                    toast.success("Simulation started");
                  }}
                  disabled={simulateApply.isPending}
                  className="border-violet-500/40 text-violet-400 hover:bg-violet-500/10"
                >
                  {simulateApply.isPending ? "Starting…" : "⚡ Simulate"}
                </Button>
                <Button
                  onClick={() => startAutoApply()}
                  disabled={autoApply.isPending}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  {autoApply.isPending ? "Checking…" : "Auto Apply"}
                </Button>
              </>
            )}
            {isApplied && (
              <span className="text-emerald-400 font-medium text-sm flex items-center gap-1">✓ Applied</span>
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
    <div
      className="cursor-pointer group p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-violet-500/25 hover:bg-white/[0.05] transition-all space-y-3"
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/15 to-indigo-500/15 border border-white/5 flex items-center justify-center text-white/40 text-sm font-bold shrink-0">
            {(job.company?.[0] ?? "?").toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-white/85 truncate text-sm">{job.title}</p>
            <p className="text-xs text-white/40">{job.company}</p>
          </div>
        </div>
        {savedAppId && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/15 shrink-0">
            Saved
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {job.location && <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/5 text-white/35">{job.location}</span>}
        {job.is_remote && <span className="px-2 py-0.5 rounded-lg bg-blue-500/10 border border-blue-500/15 text-blue-400">Remote</span>}
        {salary && <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 border border-emerald-500/15 text-emerald-400">{salary}</span>}
        <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/5 text-white/25 capitalize">{jobSourceLabel(job)}</span>
      </div>
      {job.skills_required && job.skills_required.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {job.skills_required.slice(0, 4).map((s) => (
            <span key={s} className="text-xs bg-violet-500/8 border border-violet-500/15 text-violet-300/70 px-1.5 py-0.5 rounded">{s}</span>
          ))}
        </div>
      )}
      {job.description && (
        <p className="text-xs text-white/25 line-clamp-2 leading-relaxed">{job.description}</p>
      )}
    </div>
  );
}

// ── AI Smart Suggestions Panel ────────────────────────────────────────────
function SmartSuggestionsPanel({
  onSelectRole,
  onSelectCompany,
}: {
  onSelectRole: (role: string) => void;
  onSelectCompany: (company: string) => void;
}) {
  const getSuggestions = useSearchSuggestions();
  const [suggestions, setSuggestions] = useState<SearchSuggestions | null>(null);

  const handleGenerate = async () => {
    try {
      const res = await getSuggestions.mutateAsync();
      setSuggestions(res.suggestions);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Failed to generate suggestions");
    }
  };

  return (
    <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-white/30 uppercase tracking-widest">AI Suggestions</p>
        <button
          onClick={suggestions ? () => setSuggestions(null) : handleGenerate}
          disabled={getSuggestions.isPending}
          className="text-xs text-violet-400/70 hover:text-violet-300 transition-colors flex items-center gap-1 disabled:opacity-50"
        >
          {getSuggestions.isPending ? (
            <><span className="w-2.5 h-2.5 border border-violet-400/30 border-t-violet-300 rounded-full animate-spin inline-block" /> Analyzing…</>
          ) : suggestions ? "Hide" : "✨ From my resume"}
        </button>
      </div>

      {suggestions && (
        <div className="space-y-3">
          {/* Seniority + tip */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300/80 capitalize font-semibold border border-violet-500/20">
              {suggestions.seniority}
            </span>
          </div>

          {/* Suggested roles */}
          <div>
            <p className="text-[10px] text-white/25 font-semibold uppercase tracking-widest mb-1.5">Roles for you</p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.roles.map((role) => (
                <button
                  key={role}
                  onClick={() => onSelectRole(role)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300/80 border border-indigo-500/15 hover:bg-indigo-500/20 hover:text-indigo-200 transition-colors"
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          {/* Target companies */}
          <div>
            <p className="text-[10px] text-white/25 font-semibold uppercase tracking-widest mb-1.5">Target companies</p>
            <div className="space-y-1.5">
              {suggestions.target_companies.map((co) => (
                <button
                  key={co.name}
                  onClick={() => onSelectCompany(co.name)}
                  className="w-full text-left flex items-start gap-2 group"
                >
                  <span className="text-xs text-emerald-300/80 font-medium shrink-0 group-hover:text-emerald-200 transition-colors">{co.name}</span>
                  <span className="text-[10px] text-white/25 leading-tight truncate">{co.reason}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Tip */}
          <div className="px-2.5 py-2 rounded-lg bg-amber-500/5 border border-amber-500/15">
            <p className="text-[10px] text-amber-300/60 leading-relaxed">{suggestions.tip}</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Saved searches panel ─────────────────────────────────────────────────
function SavedSearchesPanel({
  onRun,
}: {
  onRun: (s: SavedSearch) => void;
}) {
  const { data: searches = [] } = useSavedSearches();
  const deleteSearch = useDeleteSavedSearch();
  const runAlert = useRunSavedSearch();
  const [runningId, setRunningId] = useState<string | null>(null);
  const [alertResults, setAlertResults] = useState<Record<string, { new_count: number; total: number }>>({});

  if (searches.length === 0) return null;

  const handleRunAlert = async (s: SavedSearch) => {
    setRunningId(s.id);
    try {
      const res = await runAlert.mutateAsync(s.id);
      setAlertResults((prev) => ({ ...prev, [s.id]: { new_count: res.new_count, total: res.total } }));
      toast.success(`Alert: ${res.new_count} new job${res.new_count !== 1 ? "s" : ""} found (${res.total} total)`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Alert run failed");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-4 space-y-3">
      <p className="text-xs font-semibold text-white/30 uppercase tracking-widest">Saved searches</p>
      <div className="flex flex-wrap gap-2">
        {searches.map((s) => {
          const alertInfo = alertResults[s.id];
          const isRunning = runningId === s.id;
          return (
            <div key={s.id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.07] group">
              <button
                onClick={() => onRun(s)}
                className="text-xs text-white/60 hover:text-white transition-colors text-left"
              >
                {s.company_name && s.query ? (
                  <><span className="text-violet-300/80">{s.query}</span> <span className="text-white/30">at</span> <span className="text-emerald-300/80">{s.company_name}</span></>
                ) : s.company_name ? (
                  <span className="text-emerald-300/80">{s.company_name}</span>
                ) : (
                  <span className="text-white/60">{s.query}</span>
                )}
              </button>
              {/* New count badge */}
              {alertInfo && alertInfo.new_count > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold shrink-0">
                  +{alertInfo.new_count}
                </span>
              )}
              {/* Run alert bell */}
              <button
                onClick={() => handleRunAlert(s)}
                disabled={isRunning}
                title="Run alert: check for new jobs"
                className="text-white/15 hover:text-amber-400 transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-50 shrink-0"
              >
                {isRunning ? (
                  <span className="w-3 h-3 border border-amber-400/30 border-t-amber-300 rounded-full animate-spin block" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                )}
              </button>
              <button
                onClick={() => deleteSearch.mutate(s.id)}
                className="text-white/15 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100 shrink-0"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Custom sites panel ────────────────────────────────────────────────────
function CustomSitesPanel() {
  const { data: sites = [] } = useCustomSites();
  const addSite = useAddCustomSite();
  const removeSite = useRemoveCustomSite();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");

  const handleAdd = async () => {
    if (!name.trim() || !url.trim()) return;
    const normalized = url.trim().startsWith("http") ? url.trim() : `https://${url.trim()}`;
    try {
      await addSite.mutateAsync({ name: name.trim(), url: normalized });
      setName(""); setUrl(""); setShowForm(false);
      toast.success(`${name} added to your scrape sources`);
    } catch {
      toast.error("Failed to add site");
    }
  };

  return (
    <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-white/30 uppercase tracking-widest">Your job sources</p>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="text-xs text-violet-400 hover:text-violet-300 transition-colors font-medium"
        >
          {showForm ? "Cancel" : "+ Add site"}
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {["LinkedIn", "Indeed", "Glassdoor", "ZipRecruiter"].map((s) => (
          <span key={s} className="text-xs px-2.5 py-1 rounded-lg bg-white/5 border border-white/5 text-white/30">
            {s}
          </span>
        ))}
        {sites.map((s) => (
          <span key={s.url} className="text-xs px-2.5 py-1 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-300 flex items-center gap-1.5">
            {s.name}
            <button
              type="button"
              onClick={() => removeSite.mutateAsync(s).catch(() => toast.error("Remove failed"))}
              className="text-violet-400/60 hover:text-red-400 transition-colors font-bold leading-none"
            >
              ×
            </button>
          </span>
        ))}
      </div>

      {showForm && (
        <div className="flex gap-2 flex-wrap items-end">
          <div className="space-y-1">
            <label className="text-xs text-white/30">Site name</label>
            <input
              placeholder="e.g. Naukri"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 px-3 rounded-lg bg-white/5 border border-white/10 text-white/70 placeholder-white/20 text-xs focus:outline-none focus:border-violet-500/50 w-36"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-white/30">URL</label>
            <input
              placeholder="naukri.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              className="h-8 px-3 rounded-lg bg-white/5 border border-white/10 text-white/70 placeholder-white/20 text-xs focus:outline-none focus:border-violet-500/50 w-48"
            />
          </div>
          <button
            type="button"
            onClick={handleAdd}
            disabled={addSite.isPending || !name.trim() || !url.trim()}
            className="h-8 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {addSite.isPending ? "Adding…" : "Add"}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────
export default function JobsPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [query, setQuery] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [location, setLocation] = useState("");
  const [jobType, setJobType] = useState("");
  const [experienceRange, setExperienceRange] = useState("");
  const [isRemote, setIsRemote] = useState<boolean | null>(null);
  const [hoursOld, setHoursOld] = useState(0);
  const [activeSearch, setActiveSearch] = useState("");
  const [activeCompany, setActiveCompany] = useState("");
  const [recentSearches, setRecentSearches] = useState<{query: string; company: string}[]>(() => {
    try { return JSON.parse(localStorage.getItem("jp_recent_searches") ?? "[]"); } catch { return []; }
  });
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [savedApps, setSavedApps] = useState<Record<string, string>>({});
  const [resultFilter, setResultFilter] = useState("");
  const [sortBy, setSortBy] = useState<"default" | "salary_asc" | "salary_desc" | "company">("default");
  const [salaryMinFilter, setSalaryMinFilter] = useState(0);
  const [onlyWithSalary, setOnlyWithSalary] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [resultsWanted, setResultsWanted] = useState(20);
  const allPlatformKeys = PLATFORMS.map((p) => p.key);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([...allPlatformKeys]);

  const { data: customSites = [] } = useCustomSites();
  const saveSearch = useSaveSearch();
  // scrapeResult holds the directly-returned jobs from the last scrape.
  // We show these immediately instead of waiting for the DB GET query,
  // which races with the session commit on the backend.
  const [scrapeResult, setScrapeResult] = useState<PaginatedResponse<Job> | null>(null);
  const { data: listData, isLoading: listLoading } = useJobs({ q: activeSearch || undefined, limit: 100 });

  type ScrapeOverride = { query?: string; company_name?: string; location?: string; sites?: string[] };

  const scrape = useMutation<PaginatedResponse<Job>, Error, ScrapeOverride | undefined>({
    mutationFn: async (override) => {
      const q = override?.query !== undefined ? override.query : query.trim();
      const c = override?.company_name !== undefined ? override.company_name : companyFilter.trim();
      const loc = override?.location !== undefined ? override.location : location.trim();
      const siteKeys = override?.sites !== undefined ? override.sites : selectedPlatforms;
      const sitesPayload = siteKeys.length < allPlatformKeys.length ? siteKeys : undefined;
      const { data } = await api.post("/jobs/scrape", {
        query: q,
        location: loc || undefined,
        results_wanted: resultsWanted,
        is_remote: isRemote ?? undefined,
        job_type: jobType || undefined,
        experience_level: experienceRange || undefined,
        hours_old: hoursOld || undefined,
        sites: sitesPayload,
        company_name: c || undefined,
      });
      return data;
    },
    onSuccess: (result, override) => {
      setScrapeResult(result);
      const q = override?.query !== undefined ? override.query : query.trim();
      const c = override?.company_name !== undefined ? override.company_name : companyFilter.trim();
      setActiveSearch(q);
      setActiveCompany(c);
      if (q || c) {
        setRecentSearches((prev) => {
          const entry = { query: q, company: c };
          const filtered = prev.filter((r) => !(r.query === q && r.company === c));
          const next = [entry, ...filtered].slice(0, 6);
          try { localStorage.setItem("jp_recent_searches", JSON.stringify(next)); } catch {}
          return next;
        });
      }
      if (result.total === 0) {
        toast.warning(q && c ? `No "${q}" jobs found at ${c}` : c ? `No jobs found at ${c}` : `No results for "${q}"`);
      } else {
        toast.success(
          q && c
            ? `Found ${result.total} "${q}" job${result.total !== 1 ? "s" : ""} at ${c}`
            : c
            ? `Found ${result.total} job${result.total !== 1 ? "s" : ""} at ${c}`
            : `Found ${result.total} job${result.total !== 1 ? "s" : ""}`,
        );
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Scrape failed");
    },
  });

  // Use scrape results directly (bypasses the commit-before-GET race condition).
  // Fall back to DB query results only when no scrape has run yet.
  const data = scrapeResult ?? listData;

  const displayedJobs = (() => {
    let items = data?.items ?? [];
    if (resultFilter.trim()) {
      const needle = resultFilter.toLowerCase();
      items = items.filter(
        (j) =>
          j.title?.toLowerCase().includes(needle) ||
          j.company?.toLowerCase().includes(needle) ||
          j.description?.toLowerCase().includes(needle) ||
          j.skills_required?.some((s) => s.toLowerCase().includes(needle))
      );
    }
    if (onlyWithSalary) {
      items = items.filter((j) => j.salary_min != null || j.salary_max != null);
    }
    if (salaryMinFilter > 0) {
      items = items.filter((j) => (j.salary_min ?? j.salary_max ?? 0) >= salaryMinFilter);
    }
    if (sortBy === "salary_desc") {
      items = [...items].sort((a, b) => (b.salary_max ?? b.salary_min ?? 0) - (a.salary_max ?? a.salary_min ?? 0));
    } else if (sortBy === "salary_asc") {
      items = [...items].sort((a, b) => (a.salary_min ?? a.salary_max ?? 0) - (b.salary_min ?? b.salary_max ?? 0));
    } else if (sortBy === "company") {
      items = [...items].sort((a, b) => (a.company ?? "").localeCompare(b.company ?? ""));
    }
    return items;
  })();

  const handleSearch = () => {
    if (!query.trim() && !companyFilter.trim()) return;
    setResultFilter("");
    scrape.mutate(undefined);
  };

  const handleClearAll = () => {
    setActiveSearch("");
    setActiveCompany("");
    setQuery("");
    setCompanyFilter("");
    setLocation("");
    setScrapeResult(null);
  };

  const handleBulkSave = async () => {
    if (bulkSelected.size === 0) return;
    setBulkSaving(true);
    const jobs = displayedJobs.filter((j) => bulkSelected.has(j.id));
    let saved = 0;
    for (const job of jobs) {
      if (savedApps[job.id]) continue;
      try {
        const { data } = await api.post("/applications", { job_id: job.id, status: "saved" });
        setSavedApps((prev) => ({ ...prev, [job.id]: data.id }));
        saved++;
      } catch { /* skip already saved */ }
    }
    setBulkSaving(false);
    setBulkSelected(new Set());
    toast.success(`${saved} job${saved !== 1 ? "s" : ""} saved to applications`);
  };

  const handleRunSavedSearch = (s: SavedSearch) => {
    setQuery(s.query);
    setCompanyFilter(s.company_name);
    setLocation(s.location);
    if (s.sites?.length) setSelectedPlatforms(s.sites);
    setResultFilter("");
    scrape.mutate({
      query: s.query,
      company_name: s.company_name,
      location: s.location,
      sites: s.sites?.length ? s.sites : undefined,
    });
  };

  const handleSaveSearch = async () => {
    const q = query.trim();
    const c = companyFilter.trim();
    if (!q && !c) return;
    try {
      await saveSearch.mutateAsync({
        label: q && c ? `${q} at ${c}` : c || q,
        query: q,
        company_name: c,
        location: location.trim(),
        sites: selectedPlatforms.length < allPlatformKeys.length ? selectedPlatforms : [],
      });
      toast.success("Search saved");
    } catch {
      toast.error("Failed to save search");
    }
  };

  const isBusy = scrape.isPending || listLoading;

  const selectClass = "h-9 px-3 rounded-xl bg-white/5 border border-white/10 text-white/60 text-sm focus:outline-none focus:border-violet-500/50 focus:bg-violet-500/5 transition-all [&>option]:bg-[#1a1a24] [&>option]:text-white/70";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Job Board</h1>
        <p className="text-white/30 text-sm mt-1">Search and apply to jobs across multiple platforms</p>
      </div>

      {/* Company + Role mode banner */}
      {query.trim() && companyFilter.trim() && !scrape.isPending && !activeSearch && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-emerald-400 shrink-0">
            <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
          </svg>
          <span className="text-xs text-emerald-400/80">
            Targeted search — will scrape <span className="font-semibold text-emerald-300">"{query.trim()}"</span> roles at <span className="font-semibold text-emerald-300">{companyFilter.trim()}</span> across all platforms
          </span>
        </div>
      )}

      {/* Search row */}
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          placeholder="Job title or role…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="h-10 px-4 rounded-xl bg-white/5 border border-white/10 text-white placeholder-white/20 text-sm focus:outline-none focus:border-violet-500/50 focus:bg-violet-500/5 transition-all w-52"
        />
        {/* Company filter */}
        <div className="relative">
          <svg
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            className={`absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none transition-colors ${companyFilter.trim() ? "text-emerald-400/60" : "text-white/25"}`}
          >
            <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
          </svg>
          <input
            type="text"
            placeholder="Company name…"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className={`h-10 pl-8 pr-7 rounded-xl border text-white placeholder-white/20 text-sm focus:outline-none transition-all w-44 ${
              companyFilter.trim()
                ? "bg-emerald-500/8 border-emerald-500/30 focus:border-emerald-400/50"
                : "bg-white/5 border-white/10 focus:border-emerald-500/50 focus:bg-emerald-500/5"
            }`}
          />
          {companyFilter && (
            <button
              onClick={() => setCompanyFilter("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50 transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>
        <input
          type="text"
          placeholder="Location (optional)"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="h-10 px-4 rounded-xl bg-white/5 border border-white/10 text-white placeholder-white/20 text-sm focus:outline-none focus:border-violet-500/50 focus:bg-violet-500/5 transition-all w-44"
        />
        <button
          onClick={handleSearch}
          disabled={isBusy || (!query.trim() && !companyFilter.trim())}
          className={`h-10 px-5 rounded-xl text-white text-sm font-semibold transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 ${
            query.trim() && companyFilter.trim()
              ? "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-500/20"
              : "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-violet-500/20"
          }`}
        >
          {scrape.isPending ? (
            <>
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Scraping…
            </>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              {query.trim() && companyFilter.trim() ? "Search at Company" : companyFilter.trim() ? "Company Search" : "Search"}
            </>
          )}
        </button>
        {(query.trim() || companyFilter.trim()) && (
          <button
            onClick={handleSaveSearch}
            disabled={saveSearch.isPending}
            className="h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-white/30 hover:text-white/60 text-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
            title="Save this search"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
            </svg>
            Save
          </button>
        )}
        {(activeSearch || activeCompany) && (
          <button
            onClick={handleClearAll}
            className="h-10 px-4 rounded-xl bg-white/5 border border-white/10 text-white/40 hover:text-white/60 text-sm transition-all"
          >
            Clear
          </button>
        )}
        {/* Fill from user preferences */}
        {user && (user.target_roles?.length > 0 || user.preferred_locations?.length > 0) && !query && !companyFilter && (
          <button
            onClick={() => {
              if (user.target_roles?.length > 0) setQuery(user.target_roles[0]);
              if (user.preferred_locations?.length > 0) setLocation(user.preferred_locations[0]);
              if (user.preferred_work_mode === "remote") setIsRemote(true);
            }}
            className="h-10 px-3 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-300/70 hover:text-violet-200 hover:bg-violet-500/15 text-xs transition-all flex items-center gap-1.5"
            title="Fill search from your job preferences"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="M12 8v4l3 3"/></svg>
            My preferences
          </button>
        )}
      </div>
      {/* Recent searches */}
      {recentSearches.length > 0 && !activeSearch && !activeCompany && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-white/20 font-medium uppercase tracking-widest shrink-0">Recent:</span>
          {recentSearches.map((r, i) => (
            <button
              key={i}
              onClick={() => {
                setQuery(r.query); setCompanyFilter(r.company); setResultFilter("");
                scrape.mutate({ query: r.query, company_name: r.company });
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/[0.06] text-white/40 hover:text-white/70 hover:bg-white/[0.06] transition-all"
            >
              {r.query && r.company ? <><span className="text-violet-300/70">{r.query}</span> <span className="text-white/20">at</span> <span className="text-emerald-300/70">{r.company}</span></> : r.query || r.company}
            </button>
          ))}
          <button onClick={() => { setRecentSearches([]); localStorage.removeItem("jp_recent_searches"); }}
            className="text-[10px] text-white/15 hover:text-white/35 transition-colors">clear</button>
        </div>
      )}

      {/* Active search context badge */}
      {(activeCompany || activeSearch) && (
        <div className="flex items-center gap-2 flex-wrap">
          {activeSearch && activeCompany ? (
            <>
              <span className="text-white/25 text-xs">Showing</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-medium">
                {activeSearch}
              </span>
              <span className="text-white/25 text-xs">at</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
                  <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                </svg>
                {activeCompany}
              </span>
            </>
          ) : activeCompany ? (
            <>
              <span className="text-white/25 text-xs">All roles at</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
                  <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                </svg>
                {activeCompany}
              </span>
            </>
          ) : (
            <>
              <span className="text-white/25 text-xs">Results for</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-medium">
                "{activeSearch}"
              </span>
            </>
          )}
        </div>
      )}

      {/* Platform selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-white/30 text-xs font-medium tracking-wide uppercase">Platforms</span>
        {PLATFORMS.map((p) => {
          const on = selectedPlatforms.includes(p.key);
          return (
            <button
              key={p.key}
              onClick={() =>
                setSelectedPlatforms((prev) =>
                  prev.includes(p.key) ? prev.filter((k) => k !== p.key) : [...prev, p.key]
                )
              }
              className={`h-7 px-3 rounded-full text-xs font-medium border transition-all ${
                on
                  ? p.color
                  : "bg-white/3 text-white/20 border-white/10 hover:text-white/40"
              }`}
            >
              {p.label}
            </button>
          );
        })}
        {selectedPlatforms.length < allPlatformKeys.length && (
          <button
            onClick={() => setSelectedPlatforms([...allPlatformKeys])}
            className="h-7 px-2 rounded-full text-xs text-white/30 hover:text-white/50 transition-all"
          >
            All
          </button>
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
        <select
          value={resultsWanted}
          onChange={(e) => setResultsWanted(Number(e.target.value))}
          className={selectClass}
        >
          <option value={10}>10 results</option>
          <option value={20}>20 results</option>
          <option value={40}>40 results</option>
          <option value={60}>60 results</option>
        </select>
      </div>

      <SmartSuggestionsPanel
        onSelectRole={(role) => { setQuery(role); setResultFilter(""); }}
        onSelectCompany={(company) => { setCompanyFilter(company); setResultFilter(""); }}
      />
      <SavedSearchesPanel onRun={handleRunSavedSearch} />
      <CustomSitesPanel />

      {scrape.isPending && (
        <div className="flex items-center gap-2.5 text-sm text-white/30 animate-pulse py-1">
          <span className="w-4 h-4 border-2 border-white/20 border-t-violet-400 rounded-full animate-spin shrink-0" />
          <span>
            {query.trim() && companyFilter.trim() ? (
              <>Searching <span className="text-white/50">"{query.trim()}"</span> roles at <span className="text-emerald-400/70">{companyFilter.trim()}</span> across {selectedPlatforms.length} platform{selectedPlatforms.length !== 1 ? "s" : ""}…</>
            ) : companyFilter.trim() ? (
              <>Searching all roles at <span className="text-emerald-400/70">{companyFilter.trim()}</span>{customSites.length > 0 ? ` + ${customSites.map((s) => s.name).join(", ")}` : ""}…</>
            ) : (
              <>Scraping {selectedPlatforms.length} platform{selectedPlatforms.length !== 1 ? "s" : ""}{customSites.length > 0 ? ` + ${customSites.map((s) => s.name).join(", ")}` : ""} for <span className="text-white/50">"{query}"</span>…</>
            )}
          </span>
        </div>
      )}

      {!isBusy && (activeSearch || activeCompany) && data?.items.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-white/20 mb-1">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          </div>
          <p className="text-white/30 text-sm">
            No jobs found{activeSearch && activeCompany ? ` for "${activeSearch}" at ${activeCompany}` : activeCompany ? ` at ${activeCompany}` : ` for "${activeSearch}"`}
          </p>
          <p className="text-white/20 text-xs">Try broader role keywords, different spelling, or add more platforms</p>
        </div>
      )}

      {!activeSearch && !activeCompany && !isBusy && (
        <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center text-white/20">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          </div>
          <p className="text-white/30 text-sm">Search for a role, company, or both</p>
          <p className="text-white/20 text-xs">Enter company + role to find specific openings at a target company</p>
        </div>
      )}

      {/* Results filter + sort — only when jobs returned */}
      {data && data.total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-0 max-w-xs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20 pointer-events-none">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
            <input
              type="text"
              placeholder="Filter results…"
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              className="h-8 pl-8 pr-3 w-full rounded-xl bg-white/5 border border-white/10 text-white/60 placeholder-white/20 text-xs focus:outline-none focus:border-violet-500/40 transition-all"
            />
            {resultFilter && (
              <button onClick={() => setResultFilter("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            )}
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-8 px-2 rounded-xl bg-white/5 border border-white/10 text-white/40 text-xs focus:outline-none focus:border-violet-500/40 transition-all [&>option]:bg-[#1a1a24]"
          >
            <option value="default">Sort: Default</option>
            <option value="salary_desc">Salary: High → Low</option>
            <option value="salary_asc">Salary: Low → High</option>
            <option value="company">Company A–Z</option>
          </select>
          {/* Salary filters */}
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              placeholder="Min salary"
              value={salaryMinFilter || ""}
              onChange={(e) => setSalaryMinFilter(e.target.value ? parseInt(e.target.value) : 0)}
              className="h-8 px-2 w-24 rounded-xl bg-white/5 border border-white/10 text-white/40 text-xs focus:outline-none focus:border-emerald-500/40 transition-all placeholder-white/20"
            />
            <button
              onClick={() => setOnlyWithSalary((v) => !v)}
              className={`h-8 px-2.5 rounded-xl border text-xs transition-all ${
                onlyWithSalary
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                  : "bg-white/5 border-white/10 text-white/30 hover:text-white/50"
              }`}
              title="Show only jobs with salary info"
            >
              $ only
            </button>
          </div>
          <span className="text-xs text-white/20 shrink-0">
            {resultFilter ? `${displayedJobs.length} of ${data.total}` : data.total} job{data.total !== 1 ? "s" : ""}
            {activeSearch && activeCompany ? ` — "${activeSearch}" at ${activeCompany}` : activeCompany ? ` at ${activeCompany}` : activeSearch ? ` for "${activeSearch}"` : ""}
          </span>
          <button
            onClick={() => {
              const rows = [
                ["Title", "Company", "Location", "Remote", "Salary Min", "Salary Max", "Currency", "Source", "URL"],
                ...displayedJobs.map((j) => [
                  j.title ?? "", j.company ?? "", j.location ?? "",
                  j.is_remote ? "Yes" : "No",
                  j.salary_min ?? "", j.salary_max ?? "", j.salary_currency ?? "",
                  j.source ?? "", j.source_url ?? "",
                ]),
              ];
              const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
              a.download = `jobs${activeCompany ? `-${activeCompany.replace(/\s+/g, "_")}` : ""}${activeSearch ? `-${activeSearch.replace(/\s+/g, "_")}` : ""}.csv`;
              a.click();
            }}
            className="h-8 px-2.5 rounded-xl bg-white/5 border border-white/10 text-white/30 hover:text-white/60 text-xs transition-all flex items-center gap-1.5 shrink-0"
            title="Export to CSV"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            CSV
          </button>
        </div>
      )}

      {/* Bulk select bar */}
      {data && displayedJobs.length > 0 && (
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              if (bulkSelected.size === displayedJobs.length) {
                setBulkSelected(new Set());
              } else {
                setBulkSelected(new Set(displayedJobs.map((j) => j.id)));
              }
            }}
            className="text-xs text-white/30 hover:text-white/60 transition-colors"
          >
            {bulkSelected.size === displayedJobs.length ? "Deselect all" : "Select all"}
          </button>
          {bulkSelected.size > 0 && (
            <>
              <span className="text-xs text-white/20">{bulkSelected.size} selected</span>
              <button
                onClick={handleBulkSave}
                disabled={bulkSaving}
                className="text-xs px-3 py-1.5 rounded-lg bg-violet-600/20 text-violet-300 border border-violet-500/25 hover:bg-violet-600/30 transition-colors disabled:opacity-50"
              >
                {bulkSaving ? "Saving…" : `Save ${bulkSelected.size} to applications`}
              </button>
              <button onClick={() => setBulkSelected(new Set())} className="text-xs text-white/20 hover:text-white/40 transition-colors">
                Clear
              </button>
            </>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {displayedJobs.map((job) => (
          <div key={job.id} className="relative group/sel">
            {/* Selection checkbox */}
            <div
              className={`absolute top-3 left-3 z-10 w-4 h-4 rounded border transition-all cursor-pointer ${
                bulkSelected.has(job.id)
                  ? "bg-violet-500 border-violet-400"
                  : "bg-white/5 border-white/20 opacity-0 group-hover/sel:opacity-100"
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setBulkSelected((prev) => {
                  const next = new Set(prev);
                  next.has(job.id) ? next.delete(job.id) : next.add(job.id);
                  return next;
                });
              }}
            >
              {bulkSelected.has(job.id) && (
                <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="w-full h-full p-0.5"><polyline points="20 6 9 17 4 12"/></svg>
              )}
            </div>
            <JobCard
              job={job}
              savedAppId={savedApps[job.id] ?? null}
              onClick={() => setSelectedJob(job)}
            />
          </div>
        ))}
      </div>

      {resultFilter && displayedJobs.length === 0 && data && data.total > 0 && (
        <p className="text-xs text-white/20 text-center py-4">No results match "{resultFilter}"</p>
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
