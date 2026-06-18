import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface GmailStatus {
  connected: boolean;
  gmail_last_sync: string | null;
}

export interface SyncResult {
  synced: number;
  emails_found: number;
}

export function useGmailStatus() {
  return useQuery<GmailStatus>({
    queryKey: ["gmail-status"],
    queryFn: () => api.get("/gmail/status").then((r) => r.data),
    staleTime: 30_000,
  });
}

export function useGmailAuthUrl() {
  return useMutation<{ url: string }, Error>({
    mutationFn: () => api.get("/gmail/auth-url").then((r) => r.data),
  });
}

export function useGmailSync() {
  const qc = useQueryClient();
  return useMutation<SyncResult, Error>({
    mutationFn: () => api.post("/gmail/sync").then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gmail-status"] });
      qc.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useGmailDisconnect() {
  const qc = useQueryClient();
  return useMutation<void, Error>({
    mutationFn: () => api.delete("/gmail/disconnect").then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gmail-status"] }),
  });
}
