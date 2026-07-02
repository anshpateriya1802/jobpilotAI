"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApplications, useUpdateApplication, useDeleteApplication, useAutoApply, useCancelAutoApply, useSimulateAutoApply, type AutoApplyResult } from "@/hooks/useApplications";
import { useGmailSync } from "@/hooks/useGmail";
import { SimProgress } from "@/components/SimProgress";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Application, ApplicationStatus, EmailThread, Job } from "@/types";

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  saved: "bg-white/5 text-white/40",
  applying: "bg-blue-500/10 text-blue-400",
  applied: "bg-indigo-500/10 text-indigo-400",
  screening: "bg-yellow-500/10 text-yellow-400",
  interview: "bg-orange-500/10 text-orange-400",
  offer: "bg-emerald-500/10 text-emerald-400",
  rejected: "bg-red-500/10 text-red-400",
  withdrawn: "bg-white/5 text-white/25",
};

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
          These fields weren't in your profile or resume:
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

// ── Cover Letter Panel ────────────────────────────────────────────────────
function CoverLetterPanel({ applicationId, coverLetter }: { applicationId: string; coverLetter: string | null }) {
  const qc = useQueryClient();
  const [generating, setGenerating] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState(coverLetter ?? "");
  const [saving, setSaving] = useState(false);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post(`/applications/${applicationId}/cover-letter`);
      setDraft(data.cover_letter);
      setEditMode(false);
      qc.invalidateQueries({ queryKey: ["application", applicationId] });
      toast.success("Cover letter generated");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch(`/applications/${applicationId}`, { cover_letter: draft });
      qc.invalidateQueries({ queryKey: ["application", applicationId] });
      setEditMode(false);
      toast.success("Cover letter saved");
    } catch {
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Cover Letter</p>
        <div className="flex items-center gap-2">
          {coverLetter && !editMode && (
            <button onClick={() => { setDraft(coverLetter); setEditMode(true); }}
              className="text-xs text-white/30 hover:text-white/60 transition-colors">Edit</button>
          )}
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="text-xs text-violet-400/70 hover:text-violet-300 transition-colors flex items-center gap-1 disabled:opacity-50"
          >
            {generating ? (
              <><span className="w-2.5 h-2.5 border border-violet-400/30 border-t-violet-300 rounded-full animate-spin" /> Generating…</>
            ) : (
              <>✨ {coverLetter ? "Regenerate" : "AI Generate"}</>
            )}
          </button>
        </div>
      </div>
      {editMode ? (
        <div className="space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            className="w-full px-3 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white/80 text-xs placeholder-white/20 focus:outline-none focus:border-violet-500/40 resize-none"
          />
          <div className="flex gap-2">
            <button onClick={handleSave} disabled={saving}
              className="text-xs px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors disabled:opacity-50">
              {saving ? "Saving…" : "Save"}
            </button>
            <button onClick={() => setEditMode(false)}
              className="text-xs px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/50 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      ) : coverLetter ? (
        <p className="text-sm text-white/50 whitespace-pre-line leading-relaxed line-clamp-6">{coverLetter}</p>
      ) : (
        <p className="text-xs text-white/20 italic">No cover letter yet — click AI Generate to create one from your resume</p>
      )}
    </div>
  );
}

// ── Draft Email Panel ─────────────────────────────────────────────────────
const EMAIL_TYPES = [
  { value: "follow_up", label: "Follow-up" },
  { value: "thank_you", label: "Thank you" },
  { value: "inquiry", label: "Inquiry" },
  { value: "withdraw", label: "Withdraw" },
] as const;

function DraftEmailPanel({ applicationId }: { applicationId: string }) {
  const [emailType, setEmailType] = useState<"follow_up" | "thank_you" | "inquiry" | "withdraw">("follow_up");
  const [email, setEmail] = useState<{ subject: string; body: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post(`/applications/${applicationId}/draft-email`, { type: emailType });
      setEmail(data.email);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Failed to draft email");
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!email) return;
    navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Draft Email</p>
        <div className="flex items-center gap-2">
          <select
            value={emailType}
            onChange={(e) => { setEmailType(e.target.value as typeof emailType); setEmail(null); }}
            className="text-xs px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/40 focus:outline-none [&>option]:bg-[#0a0915]"
          >
            {EMAIL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <button
            onClick={email ? handleCopy : handleGenerate}
            disabled={generating}
            className="text-xs text-blue-400/70 hover:text-blue-300 transition-colors flex items-center gap-1 disabled:opacity-50"
          >
            {generating ? (
              <><span className="w-2.5 h-2.5 border border-blue-400/30 border-t-blue-300 rounded-full animate-spin" /> Drafting…</>
            ) : email ? (
              copied ? "Copied!" : "Copy"
            ) : "✨ Draft"}
          </button>
          {email && (
            <button onClick={handleGenerate} disabled={generating} className="text-[10px] text-white/20 hover:text-white/40 transition-colors">↺</button>
          )}
        </div>
      </div>
      {email && (
        <div className="space-y-2 text-xs">
          <div className="px-3 py-2 rounded-lg bg-blue-500/5 border border-blue-500/15">
            <p className="text-blue-300/60 font-medium text-[10px] mb-0.5">Subject</p>
            <p className="text-white/60">{email.subject}</p>
          </div>
          <p className="text-white/50 whitespace-pre-line leading-relaxed px-1">{email.body}</p>
        </div>
      )}
    </div>
  );
}

// ── Interview Prep Panel ─────────────────────────────────────────────────
type PrepData = {
  technical: { q: string; hint: string }[];
  behavioral: { q: string; hint: string }[];
  to_ask: string[];
  tip: string;
};

function InterviewPrepPanel({ applicationId }: { applicationId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [prep, setPrep] = useState<PrepData | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const { data } = await api.post(`/applications/${applicationId}/interview-prep`);
      setPrep(data.prep);
      setOpen(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Failed to generate prep");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Interview Prep</p>
        <button
          onClick={open ? () => setOpen(false) : prep ? () => setOpen(true) : handleGenerate}
          disabled={loading}
          className="text-xs text-orange-400/70 hover:text-orange-300 transition-colors flex items-center gap-1 disabled:opacity-50"
        >
          {loading ? (
            <><span className="w-2.5 h-2.5 border border-orange-400/30 border-t-orange-300 rounded-full animate-spin" /> Generating…</>
          ) : prep ? (
            open ? "Hide" : "Show prep"
          ) : (
            "✨ AI Prep"
          )}
        </button>
      </div>

      {open && prep && (
        <div className="space-y-4 text-xs">
          {/* Tip */}
          <div className="px-3 py-2 rounded-lg bg-orange-500/8 border border-orange-500/20">
            <p className="text-orange-300/70 font-medium mb-0.5">Key tip</p>
            <p className="text-white/60">{prep.tip}</p>
          </div>

          {/* Technical */}
          <div className="space-y-2">
            <p className="text-white/30 font-semibold uppercase tracking-widest text-[10px]">Technical Questions</p>
            {prep.technical.map((item, i) => (
              <div key={i} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1">
                <p className="text-white/70 font-medium">{item.q}</p>
                <p className="text-white/35 leading-relaxed">{item.hint}</p>
              </div>
            ))}
          </div>

          {/* Behavioral */}
          <div className="space-y-2">
            <p className="text-white/30 font-semibold uppercase tracking-widest text-[10px]">Behavioral Questions</p>
            {prep.behavioral.map((item, i) => (
              <div key={i} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1">
                <p className="text-white/70 font-medium">{item.q}</p>
                <p className="text-white/35 leading-relaxed">{item.hint}</p>
              </div>
            ))}
          </div>

          {/* Questions to ask */}
          <div className="space-y-1.5">
            <p className="text-white/30 font-semibold uppercase tracking-widest text-[10px]">Ask the Interviewer</p>
            {prep.to_ask.map((q, i) => (
              <p key={i} className="text-white/50 pl-2 border-l border-white/10">{q}</p>
            ))}
          </div>

          <button
            onClick={handleGenerate}
            disabled={loading}
            className="text-[10px] text-white/20 hover:text-white/40 transition-colors"
          >
            Regenerate
          </button>
        </div>
      )}
    </div>
  );
}

// ── Job Detail Modal for Applications ────────────────────────────────────
function AppDetailModal({
  app,
  open,
  onClose,
}: {
  app: Application | null;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const autoApply = useAutoApply();
  const simulateApply = useSimulateAutoApply();
  const cancelApply = useCancelAutoApply();
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const [missingFields, setMissingFields] = useState<{ field: string; label: string }[] | null>(null);

  // Live-refresh this application's state while modal open
  const { data: liveApp } = useQuery<Application>({
    queryKey: ["application", app?.id],
    queryFn: async () => (await api.get(`/applications/${app!.id}`)).data,
    enabled: open && !!app?.id,
    refetchInterval: open ? 2000 : false,
    staleTime: 0,
  });

  const current = liveApp ?? app;
  const job = current?.job;

  if (!app || !current) return null;

  const isApplied = current.status === "applied";
  const isApplying = current.status === "applying";
  const showSim = isApplying || isApplied;
  const next = NEXT_STATUS[current.status];
  const prev = PREV_STATUS[current.status];
  const isOffer = current.status === "offer";
  const isTerminal = current.status === "rejected" || current.status === "withdrawn";
  const emailThreads: EmailThread[] = current.email_threads ?? [];

  const contactEmails = job?.raw_data?.contact_emails ?? [];
  const contactPhones = job?.raw_data?.contact_phones ?? [];

  const startAutoApply = async (extraFields?: Record<string, string>) => {
    const result: AutoApplyResult = await autoApply.mutateAsync({
      applicationId: current.id,
      extra_fields: extraFields,
    });
    if (result.status === "needs_info") {
      setMissingFields(result.missing_fields);
    } else {
      toast.success("Auto-apply started in background");
    }
  };

  const handleCancel = async () => {
    try {
      await cancelApply.mutateAsync(current.id);
      toast.success("Auto-apply cancelled");
    } catch {
      toast.error("Cancel failed");
    }
  };

  const handleAdvance = async () => {
    if (!next) return;
    await update.mutateAsync({ id: current.id, status: next });
    toast.success(`Moved to ${next}`);
  };

  const handleGoBack = async () => {
    if (!prev) return;
    await update.mutateAsync({ id: current.id, status: prev });
    toast.success(`Moved back to ${prev}`);
  };

  const handleReject = async () => {
    await update.mutateAsync({ id: current.id, status: "rejected" });
    toast.success("Offer rejected");
  };

  const handleWithdraw = async () => {
    await update.mutateAsync({ id: current.id, status: "withdrawn" });
    toast.success("Application withdrawn");
  };

  const handleRemove = async () => {
    await remove.mutateAsync(current.id);
    toast.success("Removed");
    onClose();
  };

  const salary = job?.salary_min && job?.salary_max
    ? `${job.salary_currency} ${job.salary_min.toLocaleString()}–${job.salary_max.toLocaleString()}`
    : null;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="pr-8">{job?.title ?? "Job Details"}</DialogTitle>
            {job && (
              <div className="flex flex-wrap gap-2 mt-1">
                <span className="text-muted-foreground font-medium">{job.company}</span>
                {job.location && <Badge variant="outline">{job.location}</Badge>}
                {job.is_remote && <Badge variant="secondary">Remote</Badge>}
                {salary && <Badge variant="outline">{salary}</Badge>}
                <Badge variant="outline" className="capitalize">{job.source}</Badge>
              </div>
            )}
          </DialogHeader>

          {/* Application status */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize ${STATUS_COLORS[current.status]}`}>
              {current.status}
            </span>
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
            {isApplied && <span className="text-emerald-400 font-medium text-sm">✓ Applied</span>}
          </div>

          {/* Simulation progress — auto-show when applying or applied via simulation */}
          {showSim && current.id && (
            <SimProgress
              applicationId={current.id}
              isActive={isApplying}
              notes={current.notes}
            />
          )}

          {/* AI Match Score */}
          <div className="flex items-center gap-3">
            {current.match_score != null ? (
              <div className="flex items-center gap-2">
                <div className={`h-1.5 rounded-full flex-1 max-w-24 bg-white/10 overflow-hidden`}>
                  <div
                    className={`h-full rounded-full transition-all ${
                      current.match_score >= 0.7 ? "bg-emerald-400" :
                      current.match_score >= 0.4 ? "bg-yellow-400" : "bg-red-400"
                    }`}
                    style={{ width: `${Math.round(current.match_score * 100)}%` }}
                  />
                </div>
                <span className={`text-sm font-semibold ${
                  current.match_score >= 0.7 ? "text-emerald-400" :
                  current.match_score >= 0.4 ? "text-yellow-400" : "text-red-400"
                }`}>
                  {Math.round(current.match_score * 100)}% match
                </span>
              </div>
            ) : (
              <span className="text-xs text-white/25 italic">No match score</span>
            )}
            <button
              onClick={async () => {
                try {
                  await api.post(`/applications/${current.id}/match-score`);
                  toast.success("Computing match score…");
                } catch (err: any) {
                  toast.error(err?.response?.data?.detail ?? "Failed to compute score");
                }
              }}
              className="text-xs text-violet-400/60 hover:text-violet-300 transition-colors underline underline-offset-2"
            >
              {current.match_score != null ? "Rescore" : "Score match"}
            </button>
          </div>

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
          {job?.skills_required && job.skills_required.length > 0 && (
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
          {job?.description && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Description</p>
              <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-10">{job.description}</p>
            </div>
          )}

          {/* Original link */}
          {job?.source_url && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Original Posting</p>
              <a href={job.source_url} target="_blank" rel="noopener noreferrer"
                className="text-sm text-blue-600 underline break-all">
                {job.source_url}
              </a>
            </div>
          )}

          {/* Cover Letter */}
          <CoverLetterPanel applicationId={current.id} coverLetter={current.cover_letter} />

          {/* Draft Email */}
          <DraftEmailPanel applicationId={current.id} />

          {/* Interview Prep — show for screening/interview stage */}
          {(current.status === "screening" || current.status === "interview" || current.status === "applied") && (
            <InterviewPrepPanel applicationId={current.id} />
          )}

          {/* Resume Tailoring */}
          <ResumeTailorPanel applicationId={current.id} />

          {/* Timeline Notes */}
          <TimelinePanel applicationId={current.id} />

          {/* Gmail email threads */}
          {emailThreads.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 text-red-400" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
                Emails from company ({emailThreads.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {emailThreads.map((t) => (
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

          <DialogFooter showCloseButton>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={handleRemove}
              disabled={remove.isPending}
            >
              Remove
            </Button>
            {/* Bidirectional status navigation */}
            {prev && !isApplying && (
              <Button size="sm" variant="ghost" onClick={handleGoBack} disabled={update.isPending}
                className="text-white/40 hover:text-white/70">
                ← {prev}
              </Button>
            )}
            {next && (
              <Button size="sm" variant="outline" onClick={handleAdvance} disabled={update.isPending}>
                → {next}
              </Button>
            )}
            {/* Reject offer */}
            {isOffer && (
              <Button size="sm" variant="ghost" onClick={handleReject} disabled={update.isPending}
                className="text-red-400 hover:bg-red-500/10 hover:text-red-300">
                Reject Offer
              </Button>
            )}
            {/* Withdraw */}
            {!isTerminal && !isApplying && (
              <Button size="sm" variant="ghost" onClick={handleWithdraw} disabled={update.isPending}
                className="text-white/25 hover:text-white/50">
                Withdraw
              </Button>
            )}
            {job?.source_url && (
              <a href={job.source_url} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm">View Original</Button>
              </a>
            )}
            {!isApplied && !isApplying && !isTerminal && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await simulateApply.mutateAsync(current.id);
                    toast.success("Simulation started");
                  }}
                  disabled={simulateApply.isPending}
                  className="border-violet-500/40 text-violet-400 hover:bg-violet-500/10"
                >
                  {simulateApply.isPending ? "Starting…" : "⚡ Simulate"}
                </Button>
                <Button
                  size="sm"
                  onClick={() => startAutoApply()}
                  disabled={autoApply.isPending}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  {autoApply.isPending ? "Checking…" : "Auto Apply"}
                </Button>
              </>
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

// ── Timeline Notes Panel ──────────────────────────────────────────────────
type TimelineEntry = { id: string; type: string; text: string; created_at: string };

function TimelinePanel({ applicationId }: { applicationId: string }) {
  const qc = useQueryClient();
  const [entries, setEntries] = React.useState<TimelineEntry[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const load = async () => {
    try {
      const { data } = await api.get(`/applications/${applicationId}/timeline`);
      setEntries(data.timeline ?? []);
      setLoaded(true);
      setOpen(true);
    } catch {
      toast.error("Failed to load notes");
    }
  };

  const handleAdd = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/applications/${applicationId}/timeline`, { type: "note", text: text.trim() });
      setEntries(data.timeline ?? []);
      setText("");
    } catch {
      toast.error("Failed to save note");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Notes &amp; Timeline</p>
        <button
          onClick={loaded ? () => setOpen((o) => !o) : load}
          className="text-xs text-white/30 hover:text-white/60 transition-colors"
        >
          {loaded ? (open ? "Hide" : `Show (${entries.length})`) : "Load"}
        </button>
      </div>
      {open && (
        <div className="space-y-3">
          {entries.length === 0 ? (
            <p className="text-xs text-white/20 italic">No notes yet</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {[...entries].reverse().map((e) => (
                <div key={e.id} className="flex gap-2.5">
                  <div className="flex flex-col items-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-violet-400/50 mt-1 shrink-0" />
                    <div className="w-px flex-1 bg-white/[0.05] mt-1" />
                  </div>
                  <div className="pb-3 flex-1 min-w-0">
                    <p className="text-xs text-white/60 leading-relaxed">{e.text}</p>
                    <p className="text-[10px] text-white/20 mt-0.5">
                      {new Date(e.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              placeholder="Add a note…"
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white/70 text-xs placeholder-white/20 focus:outline-none focus:border-violet-500/40 resize-none"
              onKeyDown={(e) => { if (e.key === "Enter" && e.metaKey) handleAdd(); }}
            />
            <button
              onClick={handleAdd}
              disabled={saving || !text.trim()}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/40 hover:text-white/70 text-xs transition-all disabled:opacity-30 self-end"
            >
              {saving ? "…" : "Add"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Resume Tailor Panel ───────────────────────────────────────────────────
type TailorSuggestion = { section: string; issue: string; action: string; example: string };
type TailorData = { suggestions: TailorSuggestion[]; keywords_missing: string[]; keywords_present: string[]; overall_fit: string };

function ResumeTailorPanel({ applicationId }: { applicationId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<TailorData | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const { data: res } = await api.post(`/applications/${applicationId}/tailor-resume`);
      setData(res.tailoring);
      setOpen(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? "Failed to generate tailoring suggestions");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Resume Tailoring</p>
        <button
          onClick={open ? () => setOpen(false) : data ? () => setOpen(true) : handleGenerate}
          disabled={loading}
          className="text-xs text-emerald-400/70 hover:text-emerald-300 transition-colors flex items-center gap-1 disabled:opacity-50"
        >
          {loading ? (
            <><span className="w-2.5 h-2.5 border border-emerald-400/30 border-t-emerald-300 rounded-full animate-spin" /> Analyzing…</>
          ) : data ? (
            open ? "Hide" : "Show suggestions"
          ) : (
            "✨ Tailor Resume"
          )}
        </button>
      </div>

      {open && data && (
        <div className="space-y-4 text-xs">
          {/* Overall fit */}
          <div className="px-3 py-2 rounded-lg bg-emerald-500/8 border border-emerald-500/20">
            <p className="text-emerald-300/70 font-medium mb-0.5">Overall fit</p>
            <p className="text-white/60">{data.overall_fit}</p>
          </div>

          {/* Suggestions */}
          {data.suggestions.length > 0 && (
            <div className="space-y-2">
              <p className="text-white/30 font-semibold uppercase tracking-widest text-[10px]">Suggested Edits</p>
              {data.suggestions.map((s, i) => (
                <div key={i} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/8 text-white/40 font-medium">{s.section}</span>
                    <span className="text-white/35 text-[11px]">{s.issue}</span>
                  </div>
                  <p className="text-white/70 font-medium">{s.action}</p>
                  {s.example && <p className="text-emerald-400/60 italic border-l-2 border-emerald-500/30 pl-2">{s.example}</p>}
                </div>
              ))}
            </div>
          )}

          {/* Keywords */}
          {(data.keywords_missing.length > 0 || data.keywords_present.length > 0) && (
            <div className="space-y-2">
              <p className="text-white/30 font-semibold uppercase tracking-widest text-[10px]">Keywords</p>
              {data.keywords_missing.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.keywords_missing.map((kw) => (
                    <span key={kw} className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400/70 border border-red-500/15">
                      + {kw}
                    </span>
                  ))}
                </div>
              )}
              {data.keywords_present.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.keywords_present.map((kw) => (
                    <span key={kw} className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400/70 border border-emerald-500/15">
                      ✓ {kw}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleGenerate}
            disabled={loading}
            className="text-[10px] text-white/20 hover:text-white/40 transition-colors"
          >
            Re-analyze
          </button>
        </div>
      )}
    </div>
  );
}

// ── App Card ──────────────────────────────────────────────────────────────
function AppCard({
  app, onClick, draggable, onDragStart,
}: {
  app: Application;
  onClick: () => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
}) {
  return (
    <div
      className="cursor-pointer group p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-white/[0.12] hover:bg-white/[0.05] transition-all space-y-3"
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/20 to-indigo-500/20 border border-white/5 flex items-center justify-center text-white/40 text-sm font-bold shrink-0">
            {(app.job?.company?.[0] ?? "?").toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-white/80 truncate text-sm">{app.job?.title ?? "Unknown"}</p>
            <p className="text-xs text-white/40 truncate">{app.job?.company}</p>
          </div>
        </div>
        <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize shrink-0 ${STATUS_COLORS[app.status]}`}>
          {app.status}
        </span>
      </div>
      <div className="flex items-center gap-3 text-xs text-white/25">
        {app.job?.location && <span>{app.job.location}</span>}
        {app.match_score != null && (
          <span className="text-violet-400/60">
            {Math.round(app.match_score * 100)}% match
          </span>
        )}
        {app.notes && (
          <span className="truncate">{app.notes.replace(/\[task:[^\]]+\]/, "").trim()}</span>
        )}
      </div>
    </div>
  );
}

// ── Kanban Board ─────────────────────────────────────────────────────────
const KANBAN_COLS: { status: ApplicationStatus; label: string; color: string; accent: string }[] = [
  { status: "saved",      label: "Saved",      color: "border-white/10",       accent: "bg-white/10" },
  { status: "applied",    label: "Applied",    color: "border-indigo-500/25",  accent: "bg-indigo-500/20" },
  { status: "screening",  label: "Screening",  color: "border-amber-500/25",   accent: "bg-amber-500/20" },
  { status: "interview",  label: "Interview",  color: "border-orange-500/25",  accent: "bg-orange-500/20" },
  { status: "offer",      label: "Offer",      color: "border-emerald-500/25", accent: "bg-emerald-500/20" },
  { status: "rejected",   label: "Rejected",   color: "border-red-500/20",     accent: "bg-red-500/20" },
];

function KanbanBoard({
  apps,
  onCardClick,
  onStatusChange,
}: {
  apps: Application[];
  onCardClick: (app: Application) => void;
  onStatusChange: (appId: string, status: ApplicationStatus) => void;
}) {
  const [dragOver, setDragOver] = useState<ApplicationStatus | null>(null);
  const dragIdRef = React.useRef<string | null>(null);

  const grouped = KANBAN_COLS.reduce<Record<ApplicationStatus, Application[]>>(
    (acc, col) => {
      acc[col.status] = apps.filter((a) => a.status === col.status);
      return acc;
    },
    {} as Record<ApplicationStatus, Application[]>,
  );

  return (
    <div className="flex gap-3 overflow-x-auto pb-4 min-h-[500px]" style={{ scrollbarWidth: "thin" }}>
      {KANBAN_COLS.map((col) => {
        const colApps = grouped[col.status] ?? [];
        const isOver = dragOver === col.status;
        return (
          <div
            key={col.status}
            className={`flex-shrink-0 w-56 flex flex-col rounded-2xl border transition-all ${col.color} ${
              isOver ? "bg-white/[0.07] scale-[1.01]" : "bg-white/[0.02]"
            }`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(col.status); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(null);
              if (dragIdRef.current) onStatusChange(dragIdRef.current, col.status);
              dragIdRef.current = null;
            }}
          >
            {/* Column header */}
            <div className="p-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-white/60 tracking-wide">{col.label}</span>
              <span className={`text-[11px] px-1.5 py-0.5 rounded-md font-semibold text-white/50 ${col.accent}`}>
                {colApps.length}
              </span>
            </div>
            {/* Cards */}
            <div className="flex-1 px-2 pb-2 space-y-2 overflow-y-auto" style={{ scrollbarWidth: "thin" }}>
              {colApps.map((app) => (
                <div
                  key={app.id}
                  draggable
                  onDragStart={(e) => {
                    dragIdRef.current = app.id;
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  className="cursor-grab active:cursor-grabbing"
                >
                  <div
                    className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:border-white/[0.12] hover:bg-white/[0.07] transition-all space-y-2 select-none"
                    onClick={() => onCardClick(app)}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500/20 to-indigo-500/20 border border-white/5 flex items-center justify-center text-white/40 text-xs font-bold shrink-0">
                        {(app.job?.company?.[0] ?? "?").toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-white/80 truncate text-xs leading-tight">{app.job?.title ?? "Unknown"}</p>
                        <p className="text-[11px] text-white/35 truncate">{app.job?.company}</p>
                      </div>
                    </div>
                    {app.match_score != null && (
                      <div className="flex items-center gap-1.5">
                        <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              app.match_score >= 0.7 ? "bg-emerald-400" :
                              app.match_score >= 0.4 ? "bg-yellow-400" : "bg-red-400"
                            }`}
                            style={{ width: `${Math.round(app.match_score * 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-white/30 shrink-0">{Math.round(app.match_score * 100)}%</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {colApps.length === 0 && (
                <div className={`border border-dashed rounded-xl p-3 text-center transition-all ${
                  isOver ? "border-white/20 bg-white/5" : "border-white/[0.04]"
                }`}>
                  <p className="text-[11px] text-white/15">Drop here</p>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const FILTER_STATUSES: (ApplicationStatus | "all")[] = [
  "all", "saved", "applying", "applied", "screening", "interview", "offer", "rejected",
];

export default function ApplicationsPage() {
  const [filter, setFilter] = useState<ApplicationStatus | "all">("all");
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const { data, isLoading } = useApplications(viewMode === "kanban" ? undefined : (filter === "all" ? undefined : filter));
  const gmailSync = useGmailSync();
  const updateApp = useUpdateApplication();

  const handleGmailSync = async () => {
    try {
      const result = await gmailSync.mutateAsync();
      toast.success(`Gmail sync done — ${result.emails_found} email${result.emails_found !== 1 ? "s" : ""} found across ${result.synced} application${result.synced !== 1 ? "s" : ""}`);
    } catch (err: any) {
      const msg = err?.response?.data?.detail ?? "Sync failed";
      toast.error(msg === "Gmail not connected" ? "Connect Gmail in your profile first" : msg);
    }
  };

  const handleStatusChange = async (appId: string, status: ApplicationStatus) => {
    try {
      await updateApp.mutateAsync({ id: appId, status });
      toast.success(`Moved to ${status}`);
    } catch {
      toast.error("Failed to update status");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Applications</h2>
          <p className="text-white/30 text-sm mt-1">Track and manage your job applications</p>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            <button
              onClick={() => setViewMode("list")}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md transition-all font-medium ${
                viewMode === "list" ? "bg-white/10 text-white/80" : "text-white/30 hover:text-white/50"
              }`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              List
            </button>
            <button
              onClick={() => setViewMode("kanban")}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md transition-all font-medium ${
                viewMode === "kanban" ? "bg-white/10 text-white/80" : "text-white/30 hover:text-white/50"
              }`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="11" rx="1"/><rect x="17" y="3" width="5" height="15" rx="1"/></svg>
              Board
            </button>
          </div>
          <button
            onClick={handleGmailSync}
            disabled={gmailSync.isPending}
            className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg border border-white/[0.08] text-white/40 hover:text-white/70 hover:border-white/20 hover:bg-white/5 transition-all disabled:opacity-50"
          >
            <svg className="w-3.5 h-3.5 text-red-400" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
            {gmailSync.isPending ? "Syncing…" : "Sync Gmail"}
          </button>
        </div>
      </div>

      {viewMode === "list" && (
        <div className="flex flex-wrap gap-1.5">
          {FILTER_STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`text-xs px-3 py-1.5 rounded-lg border transition-all capitalize font-medium ${
                filter === s
                  ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
                  : "border-white/[0.06] text-white/40 hover:text-white/60 hover:bg-white/5"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {isLoading && (
        <div className="flex items-center gap-2 text-white/30 text-sm py-4">
          <span className="w-4 h-4 border-2 border-white/20 border-t-violet-400 rounded-full animate-spin" />
          Loading…
        </div>
      )}

      {viewMode === "kanban" ? (
        !isLoading && (
          <KanbanBoard
            apps={data?.items ?? []}
            onCardClick={setSelectedApp}
            onStatusChange={handleStatusChange}
          />
        )
      ) : (
        <>
          {!isLoading && data?.items.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center text-white/20">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              </div>
              <p className="text-white/30 text-sm">No applications yet</p>
              <p className="text-white/20 text-xs">Go save some jobs to start tracking</p>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {data?.items.map((app) => (
              <AppCard key={app.id} app={app} onClick={() => setSelectedApp(app)} />
            ))}
          </div>
          {data && data.total > 0 && (
            <p className="text-xs text-white/20">{data.total} total application{data.total !== 1 ? "s" : ""}</p>
          )}
        </>
      )}

      <AppDetailModal
        app={selectedApp}
        open={!!selectedApp}
        onClose={() => setSelectedApp(null)}
      />
    </div>
  );
}
