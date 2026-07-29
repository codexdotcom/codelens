// src/components/LanguageSelector.tsx
"use client";

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/lib/validation";

interface Props {
  value: SupportedLanguage;
  onChange: (value: SupportedLanguage) => void;
}

const LABELS: Record<SupportedLanguage, string> = {
  python: "Python",
  javascript: "JavaScript",
  java: "Java",
};

export default function LanguageSelector({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-0">
      {SUPPORTED_LANGUAGES.map((lang, i) => (
        <button
          key={lang}
          onClick={() => onChange(lang)}
          className="px-3 h-7 text-xs font-medium border transition-colors"
          style={{
            backgroundColor: value === lang ? "var(--bg-tertiary)" : "transparent",
            color: value === lang ? "var(--text-primary)" : "var(--text-muted)",
            borderColor: "var(--border-color)",
            borderRadius: i === 0 ? "3px 0 0 3px" : i === SUPPORTED_LANGUAGES.length - 1 ? "0 3px 3px 0" : "0",
            borderLeftWidth: i === 0 ? "1px" : "0",
          }}
        >
          {LABELS[lang]}
        </button>
      ))}
    </div>
  );
}