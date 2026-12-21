// Captures the Threadshot case study screenshots from a local Threadshot dev server
// (BASE, default http://localhost:4322) that serves its built-in sample posts.
// Usage: BASE=http://localhost:4322 OUT_DIR=src/assets/threadshot node scripts/threadshot-shots/capture.mjs
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:4322";
const OUT = process.env.OUT_DIR ?? "src/assets/threadshot";
const CHROME =
  process.env.CHROME ??
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!CHROME) throw new Error("No Chrome found. Set CHROME.");

const port = 9333;
const chrome = spawn(CHROME, [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "ts-shots-"))}`,
  "about:blank",
]);
process.on("exit", () => chrome.kill());

let target;
for (let i = 0; i < 50 && !target; i++) {
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(
      (t) => t.type === "page",
    );
  } catch {}
  if (!target) await new Promise((r) => setTimeout(r, 200));
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, (msg) =>
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result),
    );
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evaluate = async (expression) =>
  (
    await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
  ).result.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(path, { width, height, scale, mobile = false }) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile,
  });
  await send("Page.navigate", { url: `${BASE}${path}` });
  await sleep(4000);
  await evaluate("document.fonts.ready.then(() => true)");
}
const save = async (name, clip) => {
  const { data } = await send("Page.captureScreenshot", {
    format: "png",
    ...(clip && { clip: { ...clip, scale: 1 } }),
  });
  writeFileSync(join(OUT, name), Buffer.from(data, "base64"));
  console.log("saved", name);
};
const rectOf = async (selector) =>
  evaluate(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; })()`,
  );

await send("Page.enable");

// The finished card for each source, at the size it exports.
for (const source of ["x", "1", "hn", "bsky", "mastodon"]) {
  await open(`/generate?sample=${source}`, {
    width: 1440,
    height: 1100,
    scale: 3,
  });
  const clip = await rectOf("#reddit-preview");
  await save(`card-${source === "1" ? "reddit" : source}.png`, clip);
}

// The editor on a phone.
await open("/generate?sample=x", {
  width: 420,
  height: 912,
  scale: 3,
  mobile: true,
});
await save("phone.png");

// Facts the case study quotes. The test count needs the suite to run; commits and
// migrations are the fallback for when the build can't reach GitHub.
const { THREADSHOT_DIR, FACTS = "src/data/threadshot.json" } = process.env;
if (THREADSHOT_DIR) {
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd: THREADSHOT_DIR, encoding: "utf8" });
  const tests = Number(/^ℹ tests (\d+)/m.exec(run("npm", ["test"]))?.[1]);
  const commits = Number(
    run("git", ["rev-list", "--count", "--since=2026-10-30", "HEAD"]).trim(),
  );
  const migrations = readdirSync(join(THREADSHOT_DIR, "migrations")).filter(
    (f) => f.endsWith(".sql"),
  ).length;
  if (!tests) throw new Error("Couldn't read the test count");
  writeFileSync(
    FACTS,
    `${JSON.stringify({ capturedOn: new Date().toISOString().slice(0, 10), build: { tests, commits, migrations } }, null, 2)}\n`,
  );
  console.log("saved facts", { tests, commits, migrations });
}

chrome.kill();
process.exit(0);
