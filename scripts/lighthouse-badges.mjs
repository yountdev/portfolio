import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { band, CATEGORIES, pageKey } from "../src/lib/lighthouse.js";
import { readHistory, readScores } from "./lighthouse-lib.mjs";

const OUT = "badges";
const MAX_HISTORY = 200;

const BADGE_COLORS = { pass: "brightgreen", average: "orange", fail: "red" };

const scores = readScores();
// Badges cover this site only, not the client sites
const site = pageKey(process.env.SITE ?? "https://yount.dev/").replace(
  /\/$/,
  "",
);
const pages = Object.entries(scores)
  .filter(([key]) => key.startsWith(`${site}/`))
  .map(([, s]) => s);

mkdirSync(OUT, { recursive: true });
for (const [key, label] of Object.entries(CATEGORIES)) {
  const avg = Math.round(
    pages.reduce((sum, s) => sum + s[key], 0) / pages.length,
  );
  writeFileSync(
    join(OUT, `${key}.json`),
    `${JSON.stringify({ schemaVersion: 1, label, message: String(avg), color: BADGE_COLORS[band(avg)] })}\n`,
  );
}

const retested = Object.keys(scores).filter((p) => scores[p].runs > 1);
const history = readHistory();
history.push({
  sha: process.env.GITHUB_SHA ?? null,
  date: new Date().toISOString(),
  event: process.env.GITHUB_EVENT_NAME ?? null,
  scores: Object.fromEntries(
    Object.entries(scores).map(([page, { runs, ...s }]) => [page, s]),
  ),
  retested,
});
writeFileSync(
  join(OUT, "history.json"),
  `${JSON.stringify(history.slice(-MAX_HISTORY), null, 2)}\n`,
);

const rows = Object.entries(scores).map(
  ([url, s]) =>
    `| \`${url}\` | ${Object.keys(CATEGORIES)
      .map((c) => s[c])
      .join(" | ")} | ${s.runs} |`,
);
const md = [
  "### Lighthouse",
  "",
  `| Page | ${Object.values(CATEGORIES).join(" | ")} | Runs |`,
  `| --- | ${Object.keys(CATEGORIES)
    .map(() => "---:")
    .join(" | ")} | ---: |`,
  ...rows,
  "",
  retested.length
    ? `Re-tested because a score was out of line with recent runs: ${retested.map((p) => `\`${p}\``).join(", ")}`
    : "No page was out of line with recent runs.",
  "",
].join("\n");
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
