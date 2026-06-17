import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Job, PaginatedResponse } from "@/types";

export function useJobs(params?: { q?: string; company?: string; is_remote?: boolean; skip?: number; limit?: number }) {
  return useQuery<PaginatedResponse<Job>>({
    queryKey: ["jobs", params],
    queryFn: async () => {
      const { data } = await api.get("/jobs", { params });
      return data;
    },
  });
}

export function useJob(id: string) {
  return useQuery<Job>({
    queryKey: ["jobs", id],
    queryFn: async () => {
      const { data } = await api.get(`/jobs/${id}`);
      return data;
    },
    enabled: !!id,
  });
}

export function useCreateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (job: Partial<Job>) => api.post("/jobs", job).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["jobs"] }),
  });
}
