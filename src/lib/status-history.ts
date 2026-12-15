import { probeSite, siteKey } from "./status.js";
import {
  type SiteCheck,
  STATUS_HISTORY_URL,
  type StatusRun,
} from "./status-view";

export type { SiteCheck, StatusRun };

export interface StatusHistoryResult {
  runs: StatusRun[];
  source: "history" | "build";
}

let historyPromise: Promise<StatusHistoryResult> | undefined;

async function buildTimeFallback(urls: string[]): Promise<StatusHistoryResult> {
  const entries = await Promise.all(
    urls.map(async (url) => {
      const check = await probeSite(url, {
        timeoutMs: 6000,
        retryDelayMs: 500,
      });
      return [siteKey(url), check] as const;
    }),
  );

  return {
    source: "build",
    runs: [
      {
        date: new Date().toISOString(),
        event: "build",
        sha: null,
        checks: Object.fromEntries(entries),
      },
    ],
  };
}

// One fetch per build; falls back to a live build-time probe before the first Action run
export function loadStatusHistory(
  fallbackUrls: string[],
): Promise<StatusHistoryResult> {
  historyPromise ??= fetch(STATUS_HISTORY_URL)
    .then(async (r) => {
      if (!r.ok) return buildTimeFallback(fallbackUrls);
      const runs = (await r.json()) as StatusRun[];
      if (!Array.isArray(runs) || runs.length === 0) {
        return buildTimeFallback(fallbackUrls);
      }
      return { source: "history" as const, runs };
    })
    .catch(() => buildTimeFallback(fallbackUrls));

  return historyPromise;
}
