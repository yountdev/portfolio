export type Scores = Record<string, number>;

export interface LighthouseRun {
  date: string;
  event?: string | null;
  sha?: string | null;
  scores: Record<string, Scores>;
}

const HISTORY_URL =
  "https://raw.githubusercontent.com/yountdev/portfolio/lighthouse/history.json";

// One request per build, shared across every case study and /performance
let historyPromise: Promise<LighthouseRun[]> | undefined;

export function loadLighthouseHistory(): Promise<LighthouseRun[]> {
  historyPromise ??= fetch(HISTORY_URL)
    .then((r) => (r.ok ? (r.json() as Promise<LighthouseRun[]>) : []))
    .catch(() => []);
  return historyPromise;
}

export type PageMetrics = Partial<Record<"lcp" | "cls" | "tbt", number>>;

// Runs recorded before metrics were tracked have none
export const metricsOf = (run: LighthouseRun, key: string): PageMetrics =>
  (run.scores[key] as { metrics?: PageMetrics }).metrics ?? {};
