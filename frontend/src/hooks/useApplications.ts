import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Application, ApplicationStatus, PaginatedResponse } from "@/types";

export function useApplications(status?: ApplicationStatus) {
  return useQuery<PaginatedResponse<Application>>({
    queryKey: ["applications", status],
    queryFn: async () => {
      const { data } = await api.get("/applications", { params: status ? { status } : {} });
      return data;
    },
  });
}

export function useCreateApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { job_id: string; cover_letter?: string; notes?: string }) =>
      api.post("/applications", payload).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}

export function useUpdateApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; status?: ApplicationStatus; notes?: string }) =>
      api.patch(`/applications/${id}`, data).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}

export function useDeleteApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/applications/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}
