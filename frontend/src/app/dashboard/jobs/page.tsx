"use client";
import { useState } from "react";
import { toast } from "sonner";
import { useJobs } from "@/hooks/useJobs";
import { useCreateApplication } from "@/hooks/useApplications";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Job } from "@/types";

function JobCard({ job, onApply }: { job: Job; onApply: (jobId: string) => void }) {
  const salary =
    job.salary_min && job.salary_max
      ? `${job.salary_currency} ${job.salary_min.toLocaleString()}–${job.salary_max.toLocaleString()}`
      : null;

  return (
    <Card>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{job.title}</p>
            <p className="text-sm text-muted-foreground">{job.company}</p>
          </div>
          <Button size="sm" onClick={() => onApply(job.id)}>Save</Button>
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {job.location && <Badge variant="outline">{job.location}</Badge>}
          {job.is_remote && <Badge variant="secondary">Remote</Badge>}
          {salary && <Badge variant="outline">{salary}</Badge>}
          <Badge variant="outline" className="capitalize">{job.source}</Badge>
        </div>
        {job.skills_required && job.skills_required.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {job.skills_required.slice(0, 5).map((s) => (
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

export default function JobsPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const { data, isLoading } = useJobs({ q: search || undefined, limit: 50 });
  const createApp = useCreateApplication();

  const handleApply = async (jobId: string) => {
    try {
      await createApp.mutateAsync({ job_id: jobId });
      toast.success("Added to applications");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save");
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Job Board</h2>
      <div className="flex gap-2">
        <Input
          placeholder="Search jobs…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && setSearch(query)}
          className="max-w-sm"
        />
        <Button onClick={() => setSearch(query)}>Search</Button>
        {search && <Button variant="ghost" onClick={() => { setSearch(""); setQuery(""); }}>Clear</Button>}
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}

      {!isLoading && data?.items.length === 0 && (
        <p className="text-muted-foreground text-sm">No jobs found.</p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {data?.items.map((job) => (
          <JobCard key={job.id} job={job} onApply={handleApply} />
        ))}
      </div>

      {data && (
        <p className="text-xs text-muted-foreground">{data.total} jobs total</p>
      )}
    </div>
  );
}
