import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type SavedSearch = {
  id: string;
  label: string;
  query: string;
  company_name: string;
  location: string;
  sites: string[];
  created_at: string;
};

export function useSavedSearches() {
  return useQuery<SavedSearch[]>({
    queryKey: ["saved-searches"],
    queryFn: async () => (await api.get("/auth/searches")).data,
  });
}

export function useSaveSearch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (search: Omit<SavedSearch, "id" | "created_at">) =>
      api.post("/auth/searches", search).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["saved-searches"] }),
  });
}

export function useDeleteSavedSearch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/auth/searches/${id}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["saved-searches"] }),
  });
}
