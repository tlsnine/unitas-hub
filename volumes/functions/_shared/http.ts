// Shared HTTP helpers for the hub's edge functions.
//
// Every outbound call from an edge function goes through here so the three
// properties that matter stay uniform: a bounded timeout, a bounded response
// size, and a caller-owned abort signal for request-scoped cancellation.

export const DEFAULT_TIMEOUT_MS = 8_000;
export const DEFAULT_MAX_BYTES = 2_000_000;

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Replaces the built-in timeout. Callers that pass one own their own deadline. */
  signal?: AbortSignal;
}

/** Fetch a JSON document, or throw with the host named so callers can report it. */
export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<any> {
  const {
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    signal,
  } = options;

  const host = new URL(url).host;
  const response = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    signal: signal ?? AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${host}`);

  const text = await response.text();
  if (text.length > maxBytes) throw new Error(`Response too large from ${host}`);
  return JSON.parse(text);
}

/** POST a JSON body and read a JSON response, with the same bounds as fetchJson. */
export async function postJson(
  url: string,
  body: unknown,
  options: FetchJsonOptions = {},
): Promise<any> {
  const {
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    signal,
  } = options;

  const host = new URL(url).host;
  const response = await fetch(url, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${host}`);

  const text = await response.text();
  if (text.length > maxBytes) throw new Error(`Response too large from ${host}`);
  return JSON.parse(text);
}

/** Run `fn` over `items` with at most `limit` in flight, preserving input order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function toInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function toText(value: unknown, max = 500): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export function toHttpUrl(value: unknown, max = 2048): string | null {
  const text = toText(value, max);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
