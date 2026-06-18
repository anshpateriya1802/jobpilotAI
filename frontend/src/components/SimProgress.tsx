"use client";
import { useState, useEffect, useRef } from "react";
import { api } from "@/lib/api";
import { useApplicationScreenshots } from "@/hooks/useApplications";

const STEP_LABELS: Record<string, string> = {
  "01_opening":      "Opening job listing page",
  "02_apply_button": "Found Apply button — clicking",
  "03_filling_form": "Filling contact info & resume",
  "04_uploading":    "Uploading resume file",
  "05_submitted":    "Application submitted!",
};

function AuthImg({ applicationId, name, className }: { applicationId: string; name: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const prevSrc = useRef<string | null>(null);
  const url = `/applications/${applicationId}/screenshots/${name}`;

  useEffect(() => {
    let cancelled = false;
    api.get(url, { responseType: "blob" })
      .then(({ data }) => {
        if (cancelled) return;
        const blob = URL.createObjectURL(data);
        if (prevSrc.current) URL.revokeObjectURL(prevSrc.current);
        prevSrc.current = blob;
        setSrc(blob);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [url]);

  useEffect(() => () => { if (prevSrc.current) URL.revokeObjectURL(prevSrc.current); }, []);

  if (!src) return (
    <div className={`bg-white/5 animate-pulse flex items-center justify-center ${className ?? ""}`}>
      <div className="w-4 h-4 border-2 border-violet-500/30 border-t-violet-400 rounded-full animate-spin" />
    </div>
  );
  return <img src={src} alt={name} className={className} />;
}

export function SimProgress({
  applicationId,
  isActive,
  notes,
}: {
  applicationId: string;
  isActive: boolean;
  notes?: string | null;
}) {
  const { data } = useApplicationScreenshots(applicationId, isActive);
  const screenshots = data?.screenshots ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const prevCount = useRef(0);

  // Auto-advance to latest when new screenshots arrive
  useEffect(() => {
    if (screenshots.length > prevCount.current) {
      prevCount.current = screenshots.length;
      setSelected(screenshots[screenshots.length - 1]);
    }
  }, [screenshots]);

  const current = selected ?? screenshots[screenshots.length - 1] ?? null;

  // Parse step label from notes field
  const notesLabel = notes?.replace(/\[task:[^\]]+\]/g, "").replace("[Simulation]", "").trim() || null;

  return (
    <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] overflow-hidden space-y-0">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
          <span className="text-xs font-medium text-white/50">
            {isActive ? "Auto-apply in progress" : "Simulation complete"}
          </span>
        </div>
        <span className="text-xs text-white/25">
          {screenshots.length}/5 steps
        </span>
      </div>

      {/* Step strip */}
      {screenshots.length > 0 && (
        <div className="flex gap-1.5 p-2 border-b border-white/5 overflow-x-auto">
          {Array.from({ length: 5 }, (_, i) => {
            const name = screenshots[i] ?? null;
            const stepNum = i + 1;
            const isDone = !!name;
            const isCurrent = name === current;
            return (
              <button
                key={stepNum}
                onClick={() => name && setSelected(name)}
                disabled={!isDone}
                className={`shrink-0 relative w-24 h-14 rounded-lg overflow-hidden border transition-all ${
                  isCurrent
                    ? "border-violet-500/60 ring-1 ring-violet-500/30"
                    : isDone
                    ? "border-white/10 hover:border-white/20"
                    : "border-white/5 opacity-30"
                }`}
              >
                {isDone ? (
                  <AuthImg applicationId={applicationId} name={name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-white/[0.02] flex items-center justify-center">
                    <span className="text-white/20 text-xs">{stepNum}</span>
                  </div>
                )}
                {isCurrent && (
                  <div className="absolute inset-0 border-2 border-violet-500/40 rounded-lg pointer-events-none" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Main view */}
      <div className="relative">
        {current ? (
          <AuthImg
            key={current}
            applicationId={applicationId}
            name={current}
            className="w-full rounded-none"
          />
        ) : (
          <div className="h-40 flex flex-col items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-violet-500/30 border-t-violet-400 rounded-full animate-spin" />
            <p className="text-xs text-white/30">Starting simulation…</p>
          </div>
        )}

        {/* Overlay label */}
        {current && (
          <div className="absolute bottom-0 left-0 right-0 px-3 py-2 bg-gradient-to-t from-black/70 to-transparent">
            <p className="text-xs text-white/80 font-medium">
              {STEP_LABELS[current] ?? current}
            </p>
          </div>
        )}
      </div>

      {/* Notes from backend */}
      {notesLabel && (
        <div className="px-3 py-2 border-t border-white/5">
          <p className="text-xs text-white/30 truncate">{notesLabel}</p>
        </div>
      )}
    </div>
  );
}
