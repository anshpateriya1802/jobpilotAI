"use client";
import { useState } from "react";
import { toast } from "sonner";
import { useApplications, useUpdateApplication, useDeleteApplication } from "@/hooks/useApplications";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Application, ApplicationStatus } from "@/types";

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

function AppCard({ app }: { app: Application }) {
  const update = useUpdateApplication();
  const remove = useDeleteApplication();

  const next = NEXT_STATUS[app.status];

  const advance = async () => {
    if (!next) return;
    try {
      await update.mutateAsync({ id: app.id, status: next });
      toast.success(`Moved to ${next}`);
    } catch {
      toast.error("Update failed");
    }
  };

  const del = async () => {
    try {
      await remove.mutateAsync(app.id);
      toast.success("Removed");
    } catch {
      toast.error("Delete failed");
    }
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-semibold">{app.job?.title ?? "Unknown"}</p>
            <p className="text-sm text-muted-foreground">{app.job?.company}</p>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize ${STATUS_COLORS[app.status]}`}>
            {app.status}
          </span>
        </div>
        {app.match_score != null && (
          <p className="text-xs text-muted-foreground">
            Match score: <span className="font-medium">{Math.round(app.match_score * 100)}%</span>
          </p>
        )}
        {app.notes && <p className="text-xs text-muted-foreground line-clamp-2">{app.notes}</p>}
        <div className="flex gap-2 pt-1">
          {next && (
            <Button size="sm" variant="outline" onClick={advance} disabled={update.isPending}>
              → {next}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-destructive" onClick={del} disabled={remove.isPending}>
            Remove
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

const FILTER_STATUSES: (ApplicationStatus | "all")[] = [
  "all", "saved", "applying", "applied", "screening", "interview", "offer", "rejected",
];

export default function ApplicationsPage() {
  const [filter, setFilter] = useState<ApplicationStatus | "all">("all");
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
          <AppCard key={app.id} app={app} />
        ))}
      </div>

      {data && data.total > 0 && (
        <p className="text-xs text-muted-foreground">{data.total} total</p>
      )}
    </div>
  );
}
