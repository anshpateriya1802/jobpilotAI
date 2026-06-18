import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CustomJobSite } from "@/types";

export function useCustomSites() {
  return useQuery<CustomJobSite[]>({
    queryKey: ["custom-sites"],
    queryFn: async () => (await api.get("/auth/sites")).data,
  });
}

export function useAddCustomSite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (site: CustomJobSite) => api.post("/auth/sites", site).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["custom-sites"] });
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}

export function useRemoveCustomSite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (site: CustomJobSite) =>
      api.delete("/auth/sites", { data: site }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["custom-sites"] });
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}
