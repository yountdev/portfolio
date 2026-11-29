import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

// Reads Lighthouse JSON reports from .lighthouseci/ and writes
//   badges/<category>.json   shields.io endpoint badges
//   a Markdown table to $GITHUB_STEP_SUMMARY (and stdout)
const IN = ".lighthouseci";
const OUT = "badges";
const CATEGORIES = {
  performance: "Performance",
  accessibility: "Accessibility",
  "best-practices": "Best Practices",
  seo: "SEO",
};

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const color = (n) => (n >= 90 ? "brightgreen" : n >= 50 ? "orange" : "red");

const byUrl = new Map();
for (const f of readdirSync(IN).filter((f) => /^lhr-.*\.json$/.test(f))) {
  const lhr = JSON.parse(readFileSync(join(IN, f), "utf8"));
  const url = new URL(lhr.finalDisplayedUrl ?? lhr.finalUrl).pathname;
  if (!byUrl.has(url)) byUrl.set(url, []);
  byUrl.get(url).push(lhr);
}
if (byUrl.size === 0) throw new Error(`No Lighthouse reports in ${IN}`);

const scores = {};
for (const [url, runs] of byUrl) {
  scores[url] = Object.fromEntries(
    Object.keys(CATEGORIES).map((c) => [
      c,
      Math.round(median(runs.map((r) => r.categories[c].score * 100))),
    ]),
  );
}

mkdirSync(OUT, { recursive: true });
for (const [key, label] of Object.entries(CATEGORIES)) {
  const avg = Math.round(
    Object.values(scores).reduce((sum, s) => sum + s[key], 0) / byUrl.size,
  );
  writeFileSync(
    join(OUT, `${key}.json`),
    `${JSON.stringify({ schemaVersion: 1, label, message: String(avg), color: color(avg) })}\n`,
  );
}

const rows = Object.entries(scores).map(
  ([url, s]) =>
    `| \`${url}\` | ${Object.keys(CATEGORIES)
      .map((c) => s[c])
      .join(" | ")} |`,
);
const md = [
  "### Lighthouse (median of runs)",
  "",
  `| Page | ${Object.values(CATEGORIES).join(" | ")} |`,
  `| --- | ${Object.keys(CATEGORIES)
    .map(() => "---:")
    .join(" | ")} |`,
  ...rows,
  "",
].join("\n");
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
