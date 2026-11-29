import {
  baseline,
  CATEGORIES,
  readHistory,
  readScores,
} from "./lighthouse-lib.mjs";

// Prints the URL of each page with a score more than TOLERANCE points off its baseline
const TOLERANCE = Number(process.env.TOLERANCE ?? 5);
const site = process.env.SITE.replace(/\/$/, "");
const history = readHistory();

for (const [page, now] of Object.entries(readScores())) {
  const base = baseline(history, page);
  if (!base) continue;
  const off = Object.keys(CATEGORIES)
    .filter((c) => Math.abs(now[c] - base[c]) > TOLERANCE)
    .map((c) => `${CATEGORIES[c]} ${now[c]} (usually ${base[c]})`);
  if (off.length === 0) continue;
  console.error(`${page}: ${off.join(", ")}`);
  console.log(`${site}${page}`);
}
