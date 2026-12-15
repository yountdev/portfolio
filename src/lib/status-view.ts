// Browser-safe view model and formatting helpers for /status (no Node builtins)

export type StatusBand = "pass" | "average" | "fail";

export interface SiteCheck {
  ok: boolean;
  status: number | null;
  latencyMs: number | null;
  tlsVersion: string | null;
  certValid: boolean;
  certValidTo: string | null;
  certDaysLeft: number | null;
  certIssuer: string | null;
  retried: boolean;
  error: string | null;
}

export interface StatusRun {
  date: string;
  event?: string | null;
  sha?: string | null;
  checks: Record<string, SiteCheck>;
}

export interface BaseSiteMeta {
  label: string;
  shortLabel: string;
  sublabel: string;
  href: string;
  key: string;
}

export interface LatencySparkline {
  points: string;
  lastX: number;
  lastY: number;
}

export interface TrackedSite {
  label: string;
  shortLabel: string;
  sublabel: string;
  href: string;
  key: string;
  latest: SiteCheck | null;
  latestBand: StatusBand | null;
  statusLabel: string;
  certBandName: StatusBand | null;
  certLabel: string;
  uptimePct: number | null;
  uptimeBandName: StatusBand | null;
  checkCount: number;
  ticks: Array<{ band: StatusBand | "empty"; title: string }>;
  latencySparkline: LatencySparkline | null;
}

export interface RunHistoryEntry {
  date: string;
  formattedDate: string;
  event: string | null;
  up: number;
  total: number;
  allUp: boolean;
  entries: Array<{
    key: string;
    label: string;
    ok: boolean;
    latencyMs: number | null;
    bandName: StatusBand;
  }>;
}

export interface StatusViewModel {
  tracked: TrackedSite[];
  latestRun: StatusRun | null;
  totalRuns: number;
  onlineCount: number;
  totalSites: number;
  allOnline: boolean;
  overallUptimePct: number | null;
  medianLatency: number | null;
  certSummaryText: string;
  certSummaryBand: StatusBand;
  runHistoryLog: RunHistoryEntry[];
}

export const STATUS_HISTORY_URL =
  "https://raw.githubusercontent.com/yountdev/portfolio/status/history.json";

export const CERT_WARN_DAYS = 14;
export const TICK_SLOTS = 24;

export const BAND_LABELS: Record<StatusBand, string> = {
  pass: "Healthy",
  average: "Warning",
  fail: "Issue",
};

export function certBand(daysLeft: number | null, valid: boolean): StatusBand {
  if (!valid || typeof daysLeft !== "number" || daysLeft < 0) return "fail";
  if (daysLeft < CERT_WARN_DAYS) return "average";
  return "pass";
}

export function checkBand(check: SiteCheck): StatusBand {
  if (!check.ok || !check.certValid) return "fail";
  if (
    typeof check.certDaysLeft === "number" &&
    check.certDaysLeft < CERT_WARN_DAYS
  ) {
    return "average";
  }
  return "pass";
}

export function uptimeBand(pct: number): StatusBand {
  if (pct >= 99) return "pass";
  if (pct >= 95) return "average";
  return "fail";
}

export function formatStatusLabel(check: SiteCheck): string {
  if (!check.ok) return check.error ?? "Down";
  if (check.status === 200) return "200 OK";
  return typeof check.status === "number" ? `HTTP ${check.status}` : "OK";
}

export function formatCertDays(
  daysLeft: number | null,
  valid: boolean,
): string {
  if (!valid) {
    if (typeof daysLeft === "number" && daysLeft < 0) return "Expired";
    return "Invalid";
  }
  if (typeof daysLeft !== "number") return "Invalid";
  if (daysLeft === 0) return "<1d";
  return `${daysLeft}d`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const thenMs = new Date(iso).getTime();
  if (Number.isNaN(thenMs)) return formatDate(iso);

  const diffSec = Math.max(0, Math.floor((nowMs - thenMs) / 1000));
  if (diffSec < 60) return "just now";

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;

  return formatDate(iso);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function buildLatencySparkline(values: number[]): LatencySparkline | null {
  const sample = values.slice(-16);
  if (sample.length < 2) return null;

  const width = 56;
  const height = 18;
  const padX = 2.5;
  const padY = 2.5;
  const minVal = Math.min(...sample);
  const maxVal = Math.max(...sample);
  const span = Math.max(20, maxVal - minVal);

  const coords = sample.map((value, index) => {
    const x = padX + (index / (sample.length - 1)) * (width - padX * 2);
    const normalized = (value - minVal) / span;
    const y = height - padY - normalized * (height - padY * 2);
    return { x, y };
  });

  const last = coords.at(-1);
  if (!last) return null;

  return {
    points: coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
    lastX: last.x,
    lastY: last.y,
  };
}

export function computeStatusView(
  baseSites: BaseSiteMeta[],
  history: StatusRun[],
): StatusViewModel {
  const tracked: TrackedSite[] = baseSites.map((row) => {
    const matching = history
      .map((run) => ({
        date: run.date,
        check: run.checks?.[row.key],
      }))
      .filter(
        (item): item is { date: string; check: SiteCheck } =>
          item.check !== undefined,
      );

    const latestEntry = matching.at(-1);
    const latest = latestEntry?.check ?? null;
    const upRuns = matching.filter((m) => m.check.ok).length;
    const uptimePct =
      matching.length > 0
        ? Math.round((upRuns / matching.length) * 1000) / 10
        : null;

    const recent = matching.slice(-TICK_SLOTS);
    const emptyCount = Math.max(0, TICK_SLOTS - recent.length);
    const ticks: TrackedSite["ticks"] = [
      ...Array.from({ length: emptyCount }, () => ({
        band: "empty" as const,
        title: "Not yet recorded",
      })),
      ...recent.map((entry) => {
        const b = checkBand(entry.check);
        const statusLabel = entry.check.ok
          ? `${formatStatusLabel(entry.check)} (${entry.check.latencyMs ?? "--"} ms)`
          : (entry.check.error ?? "Down");
        return {
          band: b,
          title: `${formatDateTime(entry.date)} UTC · ${statusLabel}`,
        };
      }),
    ];

    const latencies = matching
      .map((m) => m.check.latencyMs)
      .filter((v): v is number => typeof v === "number");

    return {
      ...row,
      latest,
      latestBand: latest ? checkBand(latest) : null,
      statusLabel: latest ? formatStatusLabel(latest) : "--",
      certBandName: latest
        ? certBand(latest.certDaysLeft, latest.certValid)
        : null,
      certLabel: latest
        ? formatCertDays(latest.certDaysLeft, latest.certValid)
        : "--",
      uptimePct,
      uptimeBandName: uptimePct !== null ? uptimeBand(uptimePct) : null,
      checkCount: matching.length,
      ticks,
      latencySparkline: buildLatencySparkline(latencies),
    };
  });

  const latestRun = history.at(-1) ?? null;
  const totalRuns = history.length;

  const onlineCount = tracked.filter((t) => t.latest?.ok).length;
  const totalSites = tracked.length;
  const allOnline = onlineCount === totalSites && totalSites > 0;

  const allCheckEntries = history.flatMap((run) =>
    Object.values(run.checks ?? {}),
  );
  const overallUptimePct =
    allCheckEntries.length > 0
      ? Math.round(
          (allCheckEntries.filter((c) => c.ok).length /
            allCheckEntries.length) *
            1000,
        ) / 10
      : null;

  const latestLatencies = tracked
    .map((t) => t.latest?.latencyMs)
    .filter((v): v is number => typeof v === "number");
  const medianLatency = median(latestLatencies);

  const invalidCertCount = tracked.filter(
    (t) => t.latest && !t.latest.certValid,
  ).length;
  const certDaysList = tracked
    .map((t) => t.latest?.certDaysLeft)
    .filter((v): v is number => typeof v === "number");
  const shortestCertDays =
    certDaysList.length > 0 ? Math.min(...certDaysList) : null;

  let certSummaryText = "--";
  let certSummaryBand: StatusBand = "pass";
  if (invalidCertCount > 0) {
    certSummaryText =
      invalidCertCount === 1 ? "1 invalid" : `${invalidCertCount} invalid`;
    certSummaryBand = "fail";
  } else if (shortestCertDays !== null) {
    certSummaryText = formatCertDays(shortestCertDays, true);
    certSummaryBand = certBand(shortestCertDays, true);
  } else {
    certSummaryBand = "fail";
  }

  const siteLabelByKey = new Map(baseSites.map((s) => [s.key, s.shortLabel]));
  const runHistoryLog: RunHistoryEntry[] = [...history].reverse().map((run) => {
    const entries = Object.entries(run.checks ?? {}).map(([key, check]) => ({
      key,
      label: siteLabelByKey.get(key) ?? key.replace(/\/$/, ""),
      ok: check.ok,
      latencyMs: check.latencyMs,
      bandName: checkBand(check),
    }));
    const up = entries.filter((e) => e.ok).length;
    return {
      date: run.date,
      formattedDate: formatDateTime(run.date),
      event: run.event ?? null,
      up,
      total: entries.length,
      allUp: up === entries.length && entries.length > 0,
      entries,
    };
  });

  return {
    tracked,
    latestRun,
    totalRuns,
    onlineCount,
    totalSites,
    allOnline,
    overallUptimePct,
    medianLatency,
    certSummaryText,
    certSummaryBand,
    runHistoryLog,
  };
}
