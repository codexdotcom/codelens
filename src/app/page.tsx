// src/app/page.tsx
"use client";

import { useState, useCallback, useEffect } from "react";
import CodeEditor from "@/components/CodeEditor";
import ReviewResults from "@/components/ReviewResults";
import LanguageSelector from "@/components/LanguageSelector";
import DifficultyToggle from "@/components/DifficultyToggle";
import ThemeToggle from "@/components/ThemeToggle";
import ReviewHistory, { addToHistory } from "@/components/ReviewHistory";
import PipelineInfo from "@/components/PipelineInfo";
import type { SupportedLanguage, DifficultyLevel } from "@/lib/validation";

interface ReviewIssue {
  type: "bug" | "style" | "performance" | "security";
  severity: "low" | "medium" | "high" | "critical";
  line?: number;
  title: string;
  explanation: string;
  suggestion: string;
  fixedCode?: string;
}

interface ReviewData {
  summary: string;
  issues: ReviewIssue[];
  overallScore: number;
  languageDetected: string;
}

interface AgentMeta {
  pastFindingsUsed: number;
  consistencyNotes: string[];
  findingsStored: number;
  pipeline: Array<{
    step: string;
    durationMs: number;
    status: string;
    detail?: string;
  }>;
  rateLimit?: { remaining: number; resetInSeconds: number };
}

const MAX_CODE_LENGTH = 15000;

export default function Home() {
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>("python");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("beginner");
  const [review, setReview] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"editor" | "results">("editor");
  const [agentMeta, setAgentMeta] = useState<AgentMeta | null>(null);

  const handleReview = useCallback(async () => {
    if (!code.trim()) {
      setError("Please paste some code to review.");
      return;
    }
    if (code.length > MAX_CODE_LENGTH) {
      setError(`Code is too long (${code.length} chars). Max is ${MAX_CODE_LENGTH}.`);
      return;
    }

    setLoading(true);
    setError(null);
    setReview(null);
    setAgentMeta(null);

    try {
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language, difficulty }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 429) {
          setError(`Rate limited. Wait ${data.retryAfterSeconds || 60}s and try again.`);
        } else if (response.status === 400 && data.details) {
          setError(data.details[0]?.message || "Invalid input.");
        } else {
          setError(data.error || "Something went wrong.");
        }
        return;
      }

      setReview(data.data);
      setMobileView("results");

      if (data.agent) {
        setAgentMeta({
          pastFindingsUsed: data.agent.pastFindingsUsed,
          consistencyNotes: data.agent.consistencyNotes,
          findingsStored: data.agent.findingsStored,
          pipeline: data.agent.pipeline,
          rateLimit: data.rateLimit,
        });
      }

      addToHistory(code, language, difficulty, data.data);
    } catch (err) {
      console.error("[CodeLens] Review request failed:", err);
      setError(
        err instanceof Error
          ? `Request failed: ${err.message}`
          : "Network error. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, [code, language, difficulty]);

  const handleRestore = useCallback(
    (restoredCode: string, restoredLang: string, restoredDiff: string, restoredReview: ReviewData) => {
      setCode(restoredCode);
      setLanguage(restoredLang as SupportedLanguage);
      setDifficulty(restoredDiff as DifficultyLevel);
      setReview(restoredReview);
      setError(null);
      setAgentMeta(null);
      setMobileView("results");
    },
    []
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!loading && code.trim()) {
          handleReview();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleReview, loading, code]);

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--bg-primary)" }}>
      {/* Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{ backgroundColor: "var(--header-bg)", borderColor: "var(--border-color)" }}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" style={{ color: "var(--accent)" }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5" />
            </svg>
            <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              CodeLens
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <div className="hidden sm:block">
              <DifficultyToggle value={difficulty} onChange={setDifficulty} />
            </div>
            <ReviewHistory onRestore={handleRestore} />
            <ThemeToggle />
          </div>
        </div>

        <div className="sm:hidden px-4 pb-2 flex justify-center">
          <DifficultyToggle value={difficulty} onChange={setDifficulty} />
        </div>
      </header>

      {/* Toolbar */}
      <div
        className="border-b"
        style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-3">
          <LanguageSelector value={language} onChange={setLanguage} />

          <div className="flex items-center gap-3">
            <span
              className="text-xs font-mono"
              style={{ color: code.length > MAX_CODE_LENGTH * 0.9 ? "var(--danger)" : "var(--text-muted)" }}
            >
              {code.length}/{MAX_CODE_LENGTH}
            </span>

            <button
              onClick={handleReview}
              disabled={loading || !code.trim()}
              className="h-7 px-4 text-xs font-semibold rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              style={{
                backgroundColor: loading || !code.trim() ? "var(--bg-tertiary)" : "var(--accent)",
                color: loading || !code.trim() ? "var(--text-muted)" : "var(--accent-text)",
              }}
            >
              {loading ? (
                <>
                  <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Running
                </>
              ) : (
                <>
                  Run
                  <kbd
                    className="hidden sm:inline text-[9px] font-mono opacity-70"
                  >
                    Ctrl+Enter
                  </kbd>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main */}
      <main className="flex-1 max-w-[1400px] mx-auto w-full">
        {/* Error */}
        {error && (
          <div
            className="mx-4 sm:mx-6 mt-3 px-3 py-2 border text-xs animate-fade-up"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--danger)",
              borderLeftWidth: "3px",
              color: "var(--danger)",
            }}
            role="alert"
          >
            {error}
          </div>
        )}

        {/* Pipeline info */}
        {agentMeta && (
          <div className="mx-4 sm:mx-6 mt-3">
            <PipelineInfo
              pastFindingsUsed={agentMeta.pastFindingsUsed}
              consistencyNotes={agentMeta.consistencyNotes}
              findingsStored={agentMeta.findingsStored}
              pipeline={agentMeta.pipeline}
              rateLimit={agentMeta.rateLimit}
            />
          </div>
        )}

        {/* Mobile tabs */}
        <div
          className="flex lg:hidden border-b mx-4 sm:mx-6 mt-3"
          style={{ borderColor: "var(--border-color)" }}
          role="tablist"
        >
          <button
            onClick={() => setMobileView("editor")}
            role="tab"
            aria-selected={mobileView === "editor"}
            className="px-4 py-2 text-xs font-medium border-b-2 transition-colors"
            style={{
              borderColor: mobileView === "editor" ? "var(--accent)" : "transparent",
              color: mobileView === "editor" ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            Code
          </button>
          <button
            onClick={() => setMobileView("results")}
            role="tab"
            aria-selected={mobileView === "results"}
            className="px-4 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5"
            style={{
              borderColor: mobileView === "results" ? "var(--accent)" : "transparent",
              color: mobileView === "results" ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            Results
            {review && (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--success)" }}
              />
            )}
          </button>
        </div>

        {/* Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 flex-1" style={{ minHeight: "calc(100vh - 140px)" }}>
          <div
            className={`border-r ${mobileView !== "editor" ? "hidden lg:block" : "block"}`}
            style={{ borderColor: "var(--border-color)" }}
            role="tabpanel"
          >
            <CodeEditor value={code} onChange={setCode} language={language} disabled={loading} />
          </div>
          <div
            className={`${mobileView !== "results" ? "hidden lg:block" : "block"}`}
            role="tabpanel"
          >
            <ReviewResults data={review} loading={loading} />
          </div>
        </div>
      </main>
    </div>
  );
}