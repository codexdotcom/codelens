/**
 * Read a positive integer from the environment, falling back if it is unset,
 * malformed, or unavailable (e.g. when the module is bundled for the browser).
 */
export function intFromEnv(name: string, fallback: number): number {
  const raw = typeof process !== "undefined" ? process.env?.[name] : undefined;
  const parsed = parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
