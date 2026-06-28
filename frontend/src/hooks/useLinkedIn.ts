import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LinkedInPerson } from "@/types";

interface LinkedInStatus {
  oauth_connected: boolean;
  session_connected: boolean;
  name: string | null;
  headline: string | null;
  profile_url: string | null;
}

interface PeopleResult {
  people: LinkedInPerson[];
  total: number;
}

interface InvitePayload {
  profile_url: string;
  message: string;
  recipient_name: string;
}

export function useLinkedInStatus() {
  return useQuery<LinkedInStatus>({
    queryKey: ["linkedin-status"],
    queryFn: async () => {
      const { data } = await api.get("/linkedin/status");
      return data;
    },
  });
}

export function useLinkedInAuthUrl() {
  return useMutation<{ url: string }>({
    mutationFn: async () => {
      const { data } = await api.get("/linkedin/auth-url");
      return data;
    },
    onSuccess: ({ url }) => { window.location.href = url; },
  });
}

export function useLinkedInSaveSession() {
  const qc = useQueryClient();
  return useMutation<{ saved: boolean }, Error, string>({
    mutationFn: async (li_at: string) => {
      const { data } = await api.post("/linkedin/session", { li_at });
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["linkedin-status"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useLinkedInDisconnect() {
  const qc = useQueryClient();
  return useMutation<void>({
    mutationFn: async () => { await api.delete("/linkedin/disconnect"); },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["linkedin-status"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useSearchPeople(company: string, enabled: boolean) {
  return useQuery<PeopleResult>({
    queryKey: ["linkedin-people", company],
    queryFn: async () => {
      const { data } = await api.get("/linkedin/people", { params: { company } });
      return data;
    },
    enabled: enabled && !!company,
    staleTime: 5 * 60 * 1000,
  });
}

export function useGenerateMessage() {
  return useMutation<{ message: string; length: number }, Error, { recipient_name: string; company: string; role: string }>({
    mutationFn: async (payload) => {
      const { data } = await api.post("/linkedin/message", payload);
      return data;
    },
  });
}

export function useSendInvite() {
  return useMutation<{ sent: boolean }, Error, InvitePayload>({
    mutationFn: async (payload) => {
      const { data } = await api.post("/linkedin/invite", payload);
      return data;
    },
  });
}
