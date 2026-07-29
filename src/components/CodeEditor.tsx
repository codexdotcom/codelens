// src/components/CodeEditor.tsx
"use client";

import { useCallback, useRef, useState, useEffect } from "react";
import type { SupportedLanguage } from "@/lib/validation";

interface Props {
  value: string;
  onChange: (value: string) => void;
  language: SupportedLanguage;
  disabled: boolean;
}

const MAX_FILE_SIZE = 100_000;
const ALLOWED_EXTENSIONS = /\.(py|js|ts|jsx|tsx|java|mjs|cjs|txt)$/i;

export default function CodeEditor({ value, onChange, language, disabled }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  useEffect(() => {
    if (uploadStatus) {
      const timer = setTimeout(() => setUploadStatus(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [uploadStatus]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const textarea = textareaRef.current;
        if (!textarea) return;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const newValue = value.substring(0, start) + "  " + value.substring(end);
        onChange(newValue);
        requestAnimationFrame(() => {
          textarea.selectionStart = textarea.selectionEnd = start + 2;
        });
      }
    },
    [value, onChange]
  );

  const readFile = useCallback(
    (file: File) => {
      if (file.size > MAX_FILE_SIZE) {
        setUploadStatus("File too large. Max 100KB.");
        return;
      }
      const isTextType = file.type.startsWith("text/") || file.type === "application/javascript" || file.type === "";
      const hasValidExtension = ALLOWED_EXTENSIONS.test(file.name);
      if (!isTextType && !hasValidExtension) {
        setUploadStatus("Unsupported file type.");
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result;
        if (typeof content === "string") {
          onChange(content);
          setUploadStatus(`Loaded ${file.name}`);
        }
      };
      reader.onerror = () => setUploadStatus("Failed to read file.");
      reader.readAsText(file);
    },
    [onChange]
  );

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      setIsDragging(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const files = e.dataTransfer.files;
      if (files && files.length > 0) readFile(files[0]);
    },
    [readFile]
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) readFile(files[0]);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [readFile]
  );

  const placeholders: Record<SupportedLanguage, string> = {
    python: "# Paste your Python code here...\n\ndef solution():\n    pass",
    javascript: "// Paste your JavaScript code here...\n\nfunction solution() {\n  \n}",
    java: "// Paste your Java code here...\n\npublic class Solution {\n    \n}",
  };

  return (
    <div
      className="flex flex-col h-full"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-3 h-8 border-b text-xs"
        style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
      >
        <span style={{ color: "var(--text-muted)" }}>{language}</span>
        <div className="flex items-center gap-2">
          {uploadStatus && (
            <span style={{ color: uploadStatus.startsWith("Loaded") ? "var(--success)" : "var(--danger)" }}>
              {uploadStatus}
            </span>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".py,.js,.ts,.jsx,.tsx,.java,.mjs,.cjs,.txt"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            className="text-xs transition-colors disabled:opacity-40"
            style={{ color: "var(--text-muted)" }}
          >
            Upload
          </button>
          {value && (
            <>
              <span style={{ color: "var(--border-color)" }}>|</span>
              <button
                type="button"
                onClick={() => onChange("")}
                disabled={disabled}
                className="text-xs transition-colors disabled:opacity-40"
                style={{ color: "var(--text-muted)" }}
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Editor */}
      <div className="relative flex-1">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholders[language]}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          className="custom-scrollbar w-full h-full p-4 resize-none border-0 outline-none"
          style={{
            backgroundColor: "var(--bg-code)",
            color: "#d4d4d4",
            caretColor: "#d4d4d4",
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "13px",
            lineHeight: "1.6",
            minHeight: "400px",
            tabSize: 2,
          }}
        />

        {isDragging && (
          <div
            className="absolute inset-0 flex items-center justify-center z-10 border-2 border-dashed"
            style={{ backgroundColor: "var(--overlay)", borderColor: "var(--accent)" }}
          >
            <span className="text-sm font-medium" style={{ color: "var(--accent)" }}>
              Drop file here
            </span>
          </div>
        )}
      </div>
    </div>
  );
}