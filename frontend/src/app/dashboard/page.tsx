"use client";
import { useAuthStore } from "@/store/auth";
import { useJobs } from "@/hooks/useJobs";
import { useApplications } from "@/hooks/useApplications";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function DashboardPage() {
  const { user } = useAuthStore();
  const { data: jobs } = useJobs();
  const { data: applications } = useApplications();

  const statusCounts = applications?.items.reduce<Record<string, number>>((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {}) ?? {};

  const stats = [
    { label: "Jobs Available", value: jobs?.total ?? 0 },
    { label: "Applications", value: applications?.total ?? 0 },
    { label: "Interviews", value: statusCounts["interview"] ?? 0 },
    { label: "Offers", value: statusCounts["offer"] ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">
          Welcome{user?.full_name ? `, ${user.full_name}` : ""}
        </h2>
        <p className="text-muted-foreground">Here&apos;s your job search overview.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {applications && applications.items.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold mb-3">Recent Applications</h3>
          <div className="space-y-2">
            {applications.items.slice(0, 5).map((app) => (
              <Card key={app.id} className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{app.job?.title ?? "Unknown"}</p>
                    <p className="text-sm text-muted-foreground">{app.job?.company}</p>
                  </div>
                  <span className="text-xs px-2 py-1 bg-secondary rounded-full capitalize">{app.status}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
