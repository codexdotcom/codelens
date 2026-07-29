// src/components/DifficultyToggle.tsx
"use client";

import type { DifficultyLevel } from "@/lib/validation";

interface Props {
  value: DifficultyLevel;
  onChange: (value: DifficultyLevel) => void;
}

export default function DifficultyToggle({ value, onChange }: Props) {
  return (
    <div className="flex items-center" role="radiogroup" aria-label="Feedback level">
      <button
        onClick={() => onChange("beginner")}
        role="radio"
        aria-checked={value === "beginner"}
        className="px-3 h-7 text-xs font-medium border transition-colors"
        style={{
          backgroundColor: value === "beginner" ? "var(--accent)" : "transparent",
          color: value === "beginner" ? "var(--accent-text)" : "var(--text-muted)",
          borderColor: value === "beginner" ? "var(--accent)" : "var(--border-color)",
          borderRadius: "3px 0 0 3px",
        }}
      >
        Beginner
      </button>
      <button
        onClick={() => onChange("advanced")}
        role="radio"
        aria-checked={value === "advanced"}
        className="px-3 h-7 text-xs font-medium border border-l-0 transition-colors"
        style={{
          backgroundColor: value === "advanced" ? "var(--accent)" : "transparent",
          color: value === "advanced" ? "var(--accent-text)" : "var(--text-muted)",
          borderColor: value === "advanced" ? "var(--accent)" : "var(--border-color)",
          borderRadius: "0 3px 3px 0",
        }}
      >
        Advanced
      </button>
    </div>
  );
}