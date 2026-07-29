// src/components/PipelineInfo.tsx
"use client";

import { useState } from "react";

interface PipelineStep {
  step: string;
  durationMs: number;
  status: string;
  detail?: string;
}

interface Props {
  pastFindingsUsed: number;
  consistencyNotes: string[];
  findingsStored: number;
  pipeline: PipelineStep[];
  rateLimit?: { remaining: number; resetInSeconds: number };
}

const STATUS_COLORS: Record<string, string> = {
  success: "var(--success)",
  skipped: "var(--text-muted)",
  error: "var(--danger)",
};

export default function PipelineInfo({
  pastFindingsUsed,
  consistencyNotes,
  findingsStored,
  pipeline,
  rateLimit,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const totalMs = pipeline.reduce((sum, step) => sum + step.durationMs, 0);

  return (
    <div className="border" style={{ borderColor: "var(--border-color)" }}>
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-3 h-8 flex items-center gap-3 text-left text-xs"
        style={{ backgroundColor: "var(--bg-secondary)" }}
      >
        <span style={{ color: "var(--text-muted)" }}>Pipeline</span>
        <div className="flex items-center gap-2 flex-1">
          {pipeline.map((step) => (
            <span
              key={step.step}
              className="font-mono text-[10px]"
              style={{ color: STATUS_COLORS[step.status] || "var(--text-muted)" }}
            >
              {step.step}
            </span>
          ))}
        </div>
        <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
          {(totalMs / 1000).toFixed(1)}s
        </span>
        {rateLimit && (
          <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            {rateLimit.remaining} left
          </span>
        )}
        <svg
          className="w-3 h-3 transition-transform"
          style={{ color: "var(--text-muted)", transform: expanded ? "rotate(180deg)" : "rotate(0deg)" }}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-2 border-t" style={{ borderColor: "var(--border-color)" }}>
          <div className="pt-2 space-y-1">
            {pipeline.map((step) => (
              <div key={step.step} className="flex items-center gap-2 text-xs font-mono">
                <span className="w-16" style={{ color: "var(--text-primary)" }}>{step.step}</span>
                <span className="text-[10px]" style={{ color: STATUS_COLORS[step.status] }}>
                  {step.status}
                </span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                  {step.durationMs}ms
                </span>
                {step.detail && (
                  <span className="text-[10px] truncate flex-1" style={{ color: "var(--text-muted)" }}>
                    {step.detail}
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-4 text-[10px]" style={{ color: "var(--text-muted)" }}>
            <span>Retrieved: {pastFindingsUsed}</span>
            <span>Stored: {findingsStored}</span>
          </div>

          {consistencyNotes.length > 0 && (
            <div className="pt-1 space-y-1">
              {consistencyNotes.map((note, i) => (
                <p key={i} className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {note}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}