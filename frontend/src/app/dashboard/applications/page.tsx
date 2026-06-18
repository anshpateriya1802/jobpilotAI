"use client";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApplications, useUpdateApplication, useDeleteApplication, useAutoApply, useCancelAutoApply, useApplicationScreenshots, type AutoApplyResult } from "@/hooks/useApplications";
import { api } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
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
import type { Application, ApplicationStatus, Job } from "@/types";

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  saved: "bg-gray-100 text-gray-700",
  applying: "bg-blue-100 text-blue-700",
  applied: "bg-indigo-100 text-indigo-700",
  screening: "bg-yellow-100 text-yellow-700",
  interview: "bg-orange-100 text-orange-700",
  offer: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  withdrawn: "bg-gray-100 text-gray-400",
};

const NEXT_STATUS: Partial<Record<ApplicationStatus, ApplicationStatus>> = {
  saved: "applying",
  applying: "applied",
  applied: "screening",
  screening: "interview",
  interview: "offer",
};

// ── Authenticated image ───────────────────────────────────────────────────
function useAuthImage(url: string | null): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    api.get(url, { responseType: "blob" }).then(({ data }) => {
      if (cancelled) return;
      setBlobUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(data); });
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
  const cancelApply = useCancelAutoApply();
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const [watchProgress, setWatchProgress] = useState(false);
  const [missingFields, setMissingFields] = useState<{ field: string; label: string }[] | null>(null);

  // Live-refresh this application's state while modal open
  const { data: liveApp } = useQuery<Application>({
    queryKey: ["application", app?.id],
    queryFn: async () => (await api.get(`/applications/${app!.id}`)).data,
    enabled: open && !!app?.id,
    refetchInterval: open ? 3000 : false,
  });

  const current = liveApp ?? app;
  const job = current?.job;

  const { data: screenshotData } = useApplicationScreenshots(
    watchProgress && current?.id ? current.id : null
  );
  const latestShot = screenshotData?.screenshots?.at(-1) ?? null;
  const shotBlobUrl = useAuthImage(
    latestShot && current?.id
      ? `/applications/${current.id}/screenshots/${latestShot}`
      : null
  );

  if (!app || !current) return null;

  const isApplied = current.status === "applied";
  const isApplying = current.status === "applying";
  const next = NEXT_STATUS[current.status];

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
      setWatchProgress(false);
    } catch {
      toast.error("Cancel failed");
    }
  };

  const handleAdvance = async () => {
    if (!next) return;
    await update.mutateAsync({ id: current.id, status: next });
    toast.success(`Moved to ${next}`);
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
            {isApplied && <span className="text-green-600 font-medium text-sm">✓ Applied</span>}
          </div>

          {current.notes && (
            <p className="text-xs text-muted-foreground">
              {current.notes.replace(/\[task:[^\]]+\]/, "").trim()}
            </p>
          )}

          {/* Watch progress screenshot */}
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
            {next && (
              <Button size="sm" variant="outline" onClick={handleAdvance} disabled={update.isPending}>
                → {next}
              </Button>
            )}
            {job?.source_url && (
              <a href={job.source_url} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm">View Original</Button>
              </a>
            )}
            {!isApplied && !isApplying && (
              <Button
                size="sm"
                onClick={() => startAutoApply()}
                disabled={autoApply.isPending}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {autoApply.isPending ? "Checking…" : "Auto Apply"}
              </Button>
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

// ── App Card ──────────────────────────────────────────────────────────────
function AppCard({ app, onClick }: { app: Application; onClick: () => void }) {
  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate">{app.job?.title ?? "Unknown"}</p>
            <p className="text-sm text-muted-foreground">{app.job?.company}</p>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize shrink-0 ${STATUS_COLORS[app.status]}`}>
            {app.status}
          </span>
        </div>
        {app.job?.location && (
          <p className="text-xs text-muted-foreground">{app.job.location}</p>
        )}
        {app.match_score != null && (
          <p className="text-xs text-muted-foreground">
            Match: <span className="font-medium">{Math.round(app.match_score * 100)}%</span>
          </p>
        )}
        {app.notes && (
          <p className="text-xs text-muted-foreground line-clamp-1">
            {app.notes.replace(/\[task:[^\]]+\]/, "").trim()}
          </p>
        )}
        <p className="text-xs text-muted-foreground">Click to view details</p>
      </CardContent>
    </Card>
  );
}

const FILTER_STATUSES: (ApplicationStatus | "all")[] = [
  "all", "saved", "applying", "applied", "screening", "interview", "offer", "rejected",
];

export default function ApplicationsPage() {
  const [filter, setFilter] = useState<ApplicationStatus | "all">("all");
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const { data, isLoading } = useApplications(filter === "all" ? undefined : filter);

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Applications</h2>

      <div className="flex flex-wrap gap-2">
        {FILTER_STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`text-xs px-3 py-1 rounded-full border transition-colors capitalize ${
              filter === s ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}

      {!isLoading && data?.items.length === 0 && (
        <p className="text-muted-foreground text-sm">No applications yet. Go save some jobs!</p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {data?.items.map((app) => (
          <AppCard key={app.id} app={app} onClick={() => setSelectedApp(app)} />
        ))}
      </div>

      {data && data.total > 0 && (
        <p className="text-xs text-muted-foreground">{data.total} total</p>
      )}

      <AppDetailModal
        app={selectedApp}
        open={!!selectedApp}
        onClose={() => setSelectedApp(null)}
      />
    </div>
  );
}
