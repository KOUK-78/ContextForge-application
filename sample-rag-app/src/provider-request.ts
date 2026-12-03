import { setTimeout as delay } from "node:timers/promises";

const RETRY_DELAYS_MS = [15_000, 30_000] as const;
const RETRY_STATUSES = new Set([429, 502, 503, 504]);

function retryDelay(header: string | null, fallback: number): number {
  if (header === null) return fallback;
  if (/^\d+$/.test(header)) return Number(header) * 1_000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? fallback : Math.max(0, date - Date.now());
}

export async function providerRequest(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  operation: string,
): Promise<Response> {
  const deadline = performance.now() + timeoutMs;
  const signal = AbortSignal.timeout(timeoutMs);
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, { ...init, signal });
    if (response.ok) return response;
    await response.body?.cancel().catch(() => undefined);
    const retry = RETRY_STATUSES.has(response.status);
    const fallback = RETRY_DELAYS_MS[attempt];
    const wait = retryDelay(response.headers.get("retry-after"), fallback ?? 0);
    if (!retry || fallback === undefined || performance.now() + wait >= deadline) {
      throw new Error(
        `${operation} failed with HTTP ${response.status}${retry ? " (retry budget exhausted)" : ""}`,
      );
    }
    await delay(wait, undefined, { signal });
  }
}
