// Downloads the newest nightly Off Roast backup from R2 with a read-only API token.
// usage: CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node download-backup.mjs <out.json>
import { writeFile } from "node:fs/promises";

const BUCKET = "offroast-backups";
const PREFIX = "nightly/";
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } =
  process.env;
const out = process.argv[2];
if (!token || !account || !out) {
  console.error(
    "Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and an output path.",
  );
  process.exit(1);
}

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${BUCKET}/objects`;
const headers = { Authorization: `Bearer ${token}` };

async function request(url) {
  const res = await fetch(url, { headers });
  if (!res.ok)
    throw new Error(
      `${res.status} ${res.statusText} for ${url.replace(account, "<account>")}`,
    );
  return res;
}

const keys = [];
let cursor;
do {
  const url = new URL(base);
  url.searchParams.set("prefix", PREFIX);
  url.searchParams.set("per_page", "1000");
  if (cursor) url.searchParams.set("cursor", cursor);
  const body = await (await request(url.href)).json();
  keys.push(...body.result.map((o) => o.key));
  cursor = body.result_info?.is_truncated ? body.result_info.cursor : undefined;
} while (cursor);

const latest = keys
  .filter((k) => /offroast-\d{4}-\d{2}-\d{2}\.json$/.test(k))
  .sort()
  .at(-1);
if (!latest) throw new Error(`No backups found under ${PREFIX}`);

const backup = await (
  await request(`${base}/${encodeURIComponent(latest)}`)
).text();
JSON.parse(backup);
await writeFile(out, backup);
console.log(`Downloaded ${latest}`);
