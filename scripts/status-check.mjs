import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checkBand, probeSite, siteKey } from "../src/lib/status.js";

const OUT = process.env.STATUS_OUT ?? "status-out";
const MAX_HISTORY = 180; // ~90 days at two checks per day
const PROJECTS_DIR = "src/content/projects";
const SITE = process.env.SITE ?? "https://yount.dev/";

function discoverUrls() {
  const urls = [SITE.endsWith("/") ? SITE : `${SITE}/`];
  if (!existsSync(PROJECTS_DIR)) return urls;

  const files = readdirSync(PROJECTS_DIR)
    .filter((f) => f.endsWith(".mdx"))
    .sort();

  for (const file of files) {
    const raw = readFileSync(join(PROJECTS_DIR, file), "utf8");
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) continue;
    const fm = match[1];
    if (/^(hidden|archived):\s*true\s*$/m.test(fm)) continue;
    const urlMatch = fm.match(/^url:\s*["']?([^"'\r\n]+)["']?\s*$/m);
    if (urlMatch?.[1]) {
      urls.push(urlMatch[1].trim());
    }
  }
  return urls;
}

function readHistory(file = process.env.HISTORY) {
  if (!file || !existsSync(file)) return [];
  const text = readFileSync(file, "utf8").trim();
  return text ? JSON.parse(text) : [];
}

const urls = discoverUrls();
const results = await Promise.all(
  urls.map(async (url) => {
    const check = await probeSite(url);
    return [siteKey(url), check];
  }),
);

const checks = Object.fromEntries(results);
const total = results.length;
const upCount = results.filter(([, c]) => c.ok).length;
const certWarnCount = results.filter(
  ([, c]) => c.ok && checkBand(c) !== "pass",
).length;

const badgeColor =
  upCount < total ? "red" : certWarnCount > 0 ? "orange" : "brightgreen";

mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, "status.json"),
  `${JSON.stringify({
    schemaVersion: 1,
    label: "uptime",
    message: `${upCount}/${total} up`,
    color: badgeColor,
  })}\n`,
);

const history = readHistory();
history.push({
  sha: process.env.GITHUB_SHA ?? null,
  date: new Date().toISOString(),
  event: process.env.GITHUB_EVENT_NAME ?? null,
  checks,
});

writeFileSync(
  join(OUT, "history.json"),
  `${JSON.stringify(history.slice(-MAX_HISTORY), null, 2)}\n`,
);

const rows = results.map(([key, c]) => {
  const status = c.ok
    ? c.status === 200
      ? "200 OK"
      : `HTTP ${c.status}`
    : (c.error ?? "DOWN");
  const latency = typeof c.latencyMs === "number" ? `${c.latencyMs} ms` : "--";
  const tls = c.tlsVersion ?? "--";
  const certDays = !c.certValid
    ? typeof c.certDaysLeft === "number" && c.certDaysLeft < 0
      ? "Expired"
      : "Invalid"
    : typeof c.certDaysLeft === "number"
      ? c.certDaysLeft === 0
        ? "<1d"
        : `${c.certDaysLeft}d`
      : "--";
  const cert = `${certDays}${c.certIssuer ? ` (${c.certIssuer})` : ""}`;
  return `| \`${key}\` | ${status} | ${latency} | ${tls} | ${cert} |`;
});

const md = [
  "### Uptime & TLS",
  "",
  "| Site | Status | Latency | TLS | Cert |",
  "| --- | --- | ---: | --- | --- |",
  ...rows,
  "",
  `${upCount}/${total} sites online.`,
  "",
].join("\n");

console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}
