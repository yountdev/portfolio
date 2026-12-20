import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIES, METRICS, pageKey } from "../src/lib/lighthouse.js";

export const REPORTS = ".lighthouseci";

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function readScores(dir = REPORTS) {
  const byUrl = new Map();
  for (const f of readdirSync(dir).filter((f) => /^lhr-.*\.json$/.test(f))) {
    const lhr = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const url = pageKey(lhr.requestedUrl ?? lhr.finalDisplayedUrl);
    if (!byUrl.has(url)) byUrl.set(url, []);
    byUrl.get(url).push(lhr);
  }
  if (byUrl.size === 0) throw new Error(`No Lighthouse reports in ${dir}`);

  const AUDITS = {
    lcp: "largest-contentful-paint",
    cls: "cumulative-layout-shift",
    tbt: "total-blocking-time",
  };
  const scores = {};
  for (const [url, runs] of byUrl) {
    scores[url] = { runs: runs.length };
    for (const c of Object.keys(CATEGORIES))
      scores[url][c] = Math.round(
        median(runs.map((r) => r.categories[c].score * 100)),
      );
    const metrics = {};
    for (const id of Object.keys(METRICS)) {
      const values = runs
        .map((r) => r.audits?.[AUDITS[id]]?.numericValue)
        .filter((v) => typeof v === "number");
      if (values.length)
        metrics[id] = Number(median(values).toFixed(id === "cls" ? 3 : 0));
    }
    if (Object.keys(metrics).length) scores[url].metrics = metrics;
  }
  return scores;
}

export function readHistory(file = process.env.HISTORY) {
  if (!file || !existsSync(file)) return [];
  const text = readFileSync(file, "utf8").trim();
  return text ? JSON.parse(text) : [];
}

// Null until a page has `min` recorded runs
export function baseline(history, page, window = 5, min = 3) {
  const past = history
    .filter((h) => h.scores?.[page])
    .slice(-window)
    .map((h) => h.scores[page]);
  if (past.length < min) return null;
  return Object.fromEntries(
    Object.keys(CATEGORIES).map((c) => [c, median(past.map((s) => s[c]))]),
  );
}
