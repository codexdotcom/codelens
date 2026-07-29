// Server-side only — reads the Anthropic API key.
// Never import this module from a client component.

import Anthropic from "@anthropic-ai/sdk";

export const REVIEW_MODEL = "claude-sonnet-5";

let client: Anthropic | null = null;

export function getAnthropicClient(): Anthropic {
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env.local");
    }
    client = new Anthropic({ apiKey });
  }
  return client;
}

/** Concatenate the text blocks of a response, skipping any non-text blocks. */
export function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
}

/**
 * Parse a JSON payload from a model response, tolerating markdown code fences
 * that the model may add despite being told not to.
 */
export function parseJson<T>(raw: string): T {
  const cleaned = raw.startsWith("```")
    ? raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "")
    : raw;
  return JSON.parse(cleaned) as T;
}
