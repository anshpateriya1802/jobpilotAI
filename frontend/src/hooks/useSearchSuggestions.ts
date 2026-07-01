import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type SearchSuggestions = {
  roles: string[];
  target_companies: { name: string; reason: string }[];
  skills_highlight: string[];
  seniority: string;
  tip: string;
};

export function useSearchSuggestions() {
  return useMutation({
    mutationFn: (): Promise<{ suggestions: SearchSuggestions }> =>
      api.post("/auth/suggestions").then((r) => r.data),
  });
}
