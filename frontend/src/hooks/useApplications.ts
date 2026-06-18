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

export interface AutoApplyResult {
  status: "started" | "needs_info";
  missing_fields: { field: string; label: string }[];
  application?: Application;
}

export function useAutoApply() {
  const qc = useQueryClient();
  return useMutation<AutoApplyResult, Error, { applicationId: string; extra_fields?: Record<string, string> }>({
    mutationFn: ({ applicationId, extra_fields }) =>
      api.post(`/applications/${applicationId}/auto-apply`, { extra_fields }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}

export function useCancelAutoApply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) =>
      api.delete(`/applications/${applicationId}/auto-apply`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}

export function useSimulateAutoApply() {
  const qc = useQueryClient();
  return useMutation<AutoApplyResult, Error, string>({
    mutationFn: (applicationId: string) =>
      api.post(`/applications/${applicationId}/auto-apply/simulate`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] }),
  });
}

export function useApplicationScreenshots(applicationId: string | null, active = true) {
  return useQuery<{ screenshots: string[]; application_id: string }>({
    queryKey: ["screenshots", applicationId],
    queryFn: async () => {
      const { data } = await api.get(`/applications/${applicationId}/screenshots`);
      return data;
    },
    enabled: !!applicationId && active,
    refetchInterval: 1200,
    staleTime: 0,
  });
}
