import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { HRContact, HRContactListResponse } from "@/types";

const KEY = "hr-contacts";

export function useHRContacts(company?: string) {
  return useQuery<HRContactListResponse>({
    queryKey: [KEY, company],
    queryFn: async () => {
      const params = company ? `?company=${encodeURIComponent(company)}` : "";
      const { data } = await api.get(`/hr-contacts${params}`);
      return data;
    },
  });
}

export function useScrapeHRContacts() {
  const qc = useQueryClient();
  return useMutation<
    HRContactListResponse,
    Error,
    { company: string; keywords?: string; max_results?: number; fetch_profile_details?: boolean }
  >({
    mutationFn: async (body) => {
      const { data } = await api.post("/hr-contacts/scrape", body);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateHRContact() {
  const qc = useQueryClient();
  return useMutation<HRContact, Error, { id: string; data: Partial<HRContact> }>({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/hr-contacts/${id}`, data);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteHRContact() {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      await api.delete(`/hr-contacts/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSendInvite() {
  const qc = useQueryClient();
  return useMutation<HRContact, Error, { id: string; role?: string; message?: string }>({
    mutationFn: async ({ id, role, message }) => {
      const { data } = await api.post(`/hr-contacts/${id}/invite`, { role, message });
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useBulkDelete() {
  const qc = useQueryClient();
  return useMutation<{ deleted: number }, Error, string[] | null>({
    mutationFn: async (contact_ids) => {
      const { data } = await api.post("/hr-contacts/bulk-delete", { contact_ids });
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useBulkInvite() {
  const qc = useQueryClient();
  return useMutation<
    { sent: number; failed: number; errors: string[] },
    Error,
    { contact_ids: string[]; role?: string; message?: string }
  >({
    mutationFn: async (body) => {
      const { data } = await api.post("/hr-contacts/bulk-invite", body);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}
