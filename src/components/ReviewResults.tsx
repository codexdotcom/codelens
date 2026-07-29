// src/components/ReviewResults.tsx
"use client";

import { useState, useCallback } from "react";
import CopyButton from "./CopyButton";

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

interface Props {
  data: ReviewData | null;
  loading: boolean;
}

const TYPE_LABELS: Record<string, string> = {
  bug: "Bug",
  style: "Style",
  performance: "Performance",
  security: "Security",
};

const SEVERITY_COLORS: Record<string, string> = {
  low: "var(--text-muted)",
  medium: "var(--warning)",
  high: "#f97316",
  critical: "var(--danger)",
};

function ScoreDisplay({ score }: { score: number }) {
  const color = score >= 80 ? "var(--success)" : score >= 60 ? "var(--warning)" : "var(--danger)";
  const label = score >= 80 ? "Accepted" : score >= 60 ? "Partial" : "Wrong Answer";

  return (
    <div className="flex items-center gap-3">
      <span className="text-2xl font-bold" style={{ color }}>{score}</span>
      <div>
        <div className="text-xs font-medium" style={{ color }}>{label}</div>
        <div className="text-xs" style={{ color: "var(--text-muted)" }}>Quality Score</div>
      </div>
    </div>
  );
}

function IssueRow({ issue, index }: { issue: ReviewIssue; index: number }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="border-b last:border-b-0"
      style={{ borderColor: "var(--border-color)" }}
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-4 py-3 flex items-center gap-3 text-left transition-colors"
        style={{ backgroundColor: expanded ? "var(--bg-secondary)" : "transparent" }}
        onMouseEnter={(e) => { if (!expanded) e.currentTarget.style.backgroundColor = "var(--bg-hover)"; }}
        onMouseLeave={(e) => { if (!expanded) e.currentTarget.style.backgroundColor = "transparent"; }}
        aria-expanded={expanded}
      >
        <span className="text-xs font-mono w-5 text-right flex-shrink-0" style={{ color: "var(--text-muted)" }}>
          {index + 1}
        </span>
        <span
          className="text-[10px] font-medium uppercase w-16 flex-shrink-0"
          style={{ color: SEVERITY_COLORS[issue.severity] }}
        >
          {issue.severity}
        </span>
        <span className="text-xs font-medium flex-1 truncate" style={{ color: "var(--text-primary)" }}>
          {issue.title}
        </span>
        <span
          className="text-[10px] font-medium flex-shrink-0"
          style={{ color: "var(--text-muted)", backgroundColor: "var(--tag-bg)", padding: "1px 6px" }}
        >
          {TYPE_LABELS[issue.type]}
        </span>
        {issue.line != null && (
          <span className="text-[10px] font-mono flex-shrink-0" style={{ color: "var(--text-muted)" }}>
            L{issue.line}
          </span>
        )}
        <svg
          className="w-3.5 h-3.5 flex-shrink-0 transition-transform duration-150"
          style={{ color: "var(--text-muted)", transform: expanded ? "rotate(180deg)" : "rotate(0deg)" }}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 ml-8 space-y-3" style={{ borderColor: "var(--border-color)" }}>
          <div>
            <div className="text-[10px] font-semibold uppercase mb-1" style={{ color: "var(--text-muted)" }}>
              Problem
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {issue.explanation}
            </p>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase mb-1" style={{ color: "var(--text-muted)" }}>
              Fix
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {issue.suggestion}
            </p>
          </div>
          {issue.fixedCode && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                  Solution
                </span>
                <CopyButton text={issue.fixedCode} label="Copy" />
              </div>
              <pre
                className="p-3 text-xs overflow-x-auto custom-scrollbar"
                style={{
                  backgroundColor: "var(--bg-code)",
                  color: "#d4d4d4",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                <code>{issue.fixedCode}</code>
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

async function generatePdf(data: ReviewData) {
  const { default: jsPDF } = await import("jspdf");

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const checkPageBreak = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }
  };

  const wrapText = (text: string, maxWidth: number, fontSize: number): string[] => {
    pdf.setFontSize(fontSize);
    return pdf.splitTextToSize(text, maxWidth);
  };

  // Header
  pdf.setFontSize(16);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(38, 38, 38);
  pdf.text("CodeLens Review Report", margin, y);
  y += 8;

  pdf.setFontSize(9);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(140, 140, 140);
  pdf.text(`${new Date().toLocaleDateString()} | ${data.languageDetected} | Score: ${data.overallScore}/100`, margin, y);
  y += 4;

  pdf.setDrawColor(227, 227, 227);
  pdf.setLineWidth(0.3);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 8;

  // Summary
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(89, 89, 89);
  const summaryLines = wrapText(data.summary, contentWidth, 10);
  for (const line of summaryLines) {
    checkPageBreak(5);
    pdf.text(line, margin, y);
    y += 5;
  }
  y += 6;

  // Issues
  if (data.issues.length > 0) {
    pdf.setFontSize(12);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(38, 38, 38);
    pdf.text(`Issues (${data.issues.length})`, margin, y);
    y += 8;

    for (let i = 0; i < data.issues.length; i++) {
      const issue = data.issues[i];
      checkPageBreak(30);

      pdf.setFontSize(10);
      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(38, 38, 38);
      pdf.text(`${i + 1}. ${issue.title}`, margin, y);
      y += 5;

      pdf.setFontSize(8);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(140, 140, 140);
      const lineRef = issue.line != null ? ` | Line ${issue.line}` : "";
      pdf.text(`${issue.severity.toUpperCase()} ${issue.type}${lineRef}`, margin, y);
      y += 5;

      pdf.setFontSize(9);
      pdf.setTextColor(89, 89, 89);
      const expLines = wrapText(issue.explanation, contentWidth, 9);
      for (const line of expLines) {
        checkPageBreak(4);
        pdf.text(line, margin, y);
        y += 4;
      }
      y += 2;

      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(89, 89, 89);
      pdf.text("Fix:", margin, y);
      y += 4;

      pdf.setFont("helvetica", "normal");
      const fixLines = wrapText(issue.suggestion, contentWidth, 9);
      for (const line of fixLines) {
        checkPageBreak(4);
        pdf.text(line, margin, y);
        y += 4;
      }

      if (issue.fixedCode) {
        y += 2;
        checkPageBreak(15);
        const codeLines = wrapText(issue.fixedCode, contentWidth - 6, 8);
        const blockH = codeLines.length * 3.5 + 6;
        checkPageBreak(blockH);
        pdf.setFillColor(30, 30, 30);
        pdf.rect(margin, y - 2, contentWidth, blockH, "F");
        pdf.setFont("courier", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(212, 212, 212);
        for (const line of codeLines) {
          pdf.text(line, margin + 3, y + 2);
          y += 3.5;
        }
        y += 4;
      }

      y += 6;
    }
  }

  pdf.setTextColor(160, 160, 160);
  pdf.setFontSize(7);
  pdf.text("Generated by CodeLens", pageWidth / 2, pageHeight - 8, { align: "center" });

  pdf.save(`codelens-review-${Date.now()}.pdf`);
}

function ShareButton({ data }: { data: ReviewData }) {
  const [copied, setCopied] = useState(false);

  const handleShare = useCallback(async () => {
    const lines = [
      `CodeLens Review - Score: ${data.overallScore}/100`,
      `Language: ${data.languageDetected}`,
      "",
      data.summary,
      "",
    ];
    if (data.issues.length > 0) {
      lines.push(`Issues (${data.issues.length}):`);
      data.issues.forEach((issue, i) => {
        const lineRef = issue.line != null ? ` (line ${issue.line})` : "";
        lines.push(`  ${i + 1}. [${issue.severity.toUpperCase()}] ${issue.title}${lineRef}`);
      });
    } else {
      lines.push("No issues found.");
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* silent */ }
  }, [data]);

  return (
    <button
      onClick={handleShare}
      className="text-xs transition-colors"
      style={{ color: copied ? "var(--success)" : "var(--text-muted)" }}
    >
      {copied ? "Copied" : "Share"}
    </button>
  );
}

export default function ReviewResults({ data, loading }: Props) {
  const [exporting, setExporting] = useState(false);

  const handleExportPdf = useCallback(async () => {
    if (!data) return;
    setExporting(true);
    try {
      await generatePdf(data);
    } catch (err) {
      console.error("PDF export failed:", err);
    } finally {
      setExporting(false);
    }
  }, [data]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center" style={{ minHeight: "400px" }}>
        <div className="text-center space-y-3">
          <div className="relative w-8 h-8 mx-auto">
            <div
              className="absolute inset-0 rounded-full border-2 animate-spin"
              style={{ borderColor: "var(--border-color)", borderTopColor: "var(--accent)" }}
            />
          </div>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>Running analysis...</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="h-full flex items-center justify-center" style={{ minHeight: "400px" }}>
        <div className="text-center space-y-2">
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>No results yet</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>Submit code to see analysis</p>
        </div>
      </div>
    );
  }

  const issuesByType = data.issues.reduce(
    (acc, issue) => {
      acc[issue.type] = (acc[issue.type] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  return (
    <div className="flex flex-col h-full">
      {/* Results toolbar */}
      <div
        className="flex items-center justify-between px-4 h-8 border-b text-xs"
        style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
      >
        <span style={{ color: "var(--text-muted)" }}>Results</span>
        <div className="flex items-center gap-3">
          <ShareButton data={data} />
          <button
            onClick={handleExportPdf}
            disabled={exporting}
            className="text-xs transition-colors disabled:opacity-40"
            style={{ color: "var(--text-muted)" }}
          >
            {exporting ? "Exporting..." : "PDF"}
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {/* Score and summary */}
        <div className="px-4 py-4 border-b" style={{ borderColor: "var(--border-color)" }}>
          <ScoreDisplay score={data.overallScore} />
          <p className="text-xs leading-relaxed mt-3" style={{ color: "var(--text-secondary)" }}>
            {data.summary}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
            {Object.entries(issuesByType).map(([type, count]) => (
              <span key={type} className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {TYPE_LABELS[type]}: {count}
              </span>
            ))}
            {data.issues.length === 0 && (
              <span className="text-[11px]" style={{ color: "var(--success)" }}>
                No issues found
              </span>
            )}
          </div>
        </div>

        {/* Issues list */}
        <div>
          {data.issues.map((issue, index) => (
            <IssueRow key={`${issue.type}-${issue.line}-${index}`} issue={issue} index={index} />
          ))}
        </div>
      </div>
    </div>
  );
}