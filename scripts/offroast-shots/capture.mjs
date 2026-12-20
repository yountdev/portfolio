// Captures the Off Roast case study screenshots and the facts its text quotes, from a local
// Off Roast server signed in through the dev bypass. Run by run.sh, which sets the env below.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { BASE, TOKEN, OUT_DIR, FACTS, SCRATCH } = process.env;
for (const [name, value] of Object.entries({
  BASE,
  TOKEN,
  OUT_DIR,
  FACTS,
  SCRATCH,
})) {
  if (!value) throw new Error(`${name} is not set`);
}

const CHROME =
  process.env.CHROME ??
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!CHROME) throw new Error("No Chrome found. Set CHROME.");

const DESKTOP = { width: 1440, height: 960, mobile: false };
const PHONE = { width: 390, height: 844, mobile: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(message) {
  throw new Error(`Capture check failed: ${message}`);
}

async function api(path) {
  const res = await fetch(`${BASE}/api/v1/${path}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) fail(`GET /api/v1/${path} returned ${res.status}`);
  return res.json();
}

// Minimal Chrome DevTools Protocol client: no dependencies, and phone widths below
// headless Chrome's minimum window size.
async function launch() {
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--force-color-profile=srgb",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${mkdtempSync(join(SCRATCH, "chrome-"))}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(100);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find((t) => t.type === "page");
    } catch {}
  }
  if (!target) fail("Chrome didn't start");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(`${msg.error.message}`)) : resolve(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: "light" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails)
      fail(
        `page script threw: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
      );
    return result.value;
  }

  return {
    evaluate,
    async open(path, { width, height, mobile }) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile,
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
      await send("Page.navigate", { url: `${BASE}${path}` });
      for (let i = 0; i < 100; i++) {
        await sleep(100);
        if ((await evaluate("document.readyState")) === "complete") break;
      }
      await evaluate("document.fonts.ready.then(() => true)");
      await sleep(800);
      if (
        await evaluate(
          `!!document.querySelector('a[href="/login"], a[href^="/login?"]')`,
        )
      ) {
        fail(`${path} is signed out`);
      }
    },
    async shoot(file) {
      await sleep(400);
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const bytes = Buffer.from(data, "base64");
      if (bytes.length < 40_000)
        fail(`${file} looks blank (${bytes.length} bytes)`);
      writeFileSync(join(OUT_DIR, file), bytes);
      console.log(`Saved ${file}`);
    },
    close() {
      ws.close();
      proc.kill();
    },
  };
}

const [bags, stats] = await Promise.all([api("bags"), api("stats")]);
if (!Array.isArray(bags) || bags.length === 0)
  fail("no bags came back from the API");

const today = new Date().toLocaleDateString("en-CA");
const rewindYear =
  new Date().getMonth() === 11
    ? new Date().getFullYear()
    : new Date().getFullYear() - 1;
const bagSummary = (bag) => ({
  id: bag.id,
  name: bag.name,
  roaster: bag.roaster?.name ?? null,
  state: bag.state,
  daysRested: bag.days_rested,
});

const browser = await launch();
let facts;
try {
  await browser.open("/", DESKTOP);
  const upNextId = await browser.evaluate(
    `(() => { const a = document.querySelector("[data-up-next] a[href*='/bags/']"); return a ? Number(a.getAttribute("href").match(/\\/bags\\/(\\d+)/)[1]) : null; })()`,
  );
  const upNext = bags.find((b) => b.id === upNextId);
  if (!upNext) fail("the Queue has no Up next bag");
  await browser.shoot("case-study.png");

  await browser.open("/", PHONE);
  await browser.shoot("mobile.png");

  const thawed = (bag) =>
    bag.freezes.some((f) => f.ended_on && f.mode !== "doses");
  const historyBag =
    bags
      .filter((b) => b.opened_on && thawed(b))
      .sort((a, b) => b.opened_on.localeCompare(a.opened_on))[0] ??
    bags
      .filter(thawed)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (!historyBag) fail("no bag has a finished freeze to show in its history");
  const lastFreeze = historyBag.freezes
    .filter((f) => f.ended_on)
    .sort((a, b) => b.ended_on.localeCompare(a.ended_on))[0];

  await browser.open(`/bags/${historyBag.id}`, PHONE);
  const framed = await browser.evaluate(`(() => {
    const heading = [...document.querySelectorAll("h2, h3")].find((h) => h.textContent.trim() === "History");
    if (!heading) return false;
    const card = heading.closest("section, article, div[class*='border']") ?? heading.parentElement;
    const bar = document.querySelector("[data-tabbar]")?.offsetHeight ?? 0;
    const bottom = card.getBoundingClientRect().bottom + scrollY;
    scrollTo(0, Math.max(0, bottom - (innerHeight - bar - 16)));
    return true;
  })()`);
  if (!framed) fail(`bag ${historyBag.id} has no History card`);
  await browser.shoot("history.png");

  await browser.open("/stats", DESKTOP);
  await browser.shoot("stats.png");

  await browser.open(`/rewind?year=${rewindYear}&slide=keepsake`, DESKTOP);
  const rewind = await browser.evaluate(`(async () => {
    const title = [...document.querySelectorAll("h2")].find((h) => /Tasting Card/.test(h.textContent));
    const lotHeading = [...document.querySelectorAll("h3")].find((h) => /were a single bag/.test(h.textContent));
    const buttons = [...document.querySelectorAll("button")];
    const button = buttons.find((b) => b.textContent.trim().startsWith("Download PNG"));
    const copy = buttons.find((b) => b.textContent.trim() === "Copy summary");
    if (!title || !lotHeading || !button || !copy) return null;
    const summary = await new Promise((resolve) => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => resolve(text) } });
      copy.click();
    });
    const line = (label) => summary.match(new RegExp("^" + label + ": (.+?)(?: \\\\(\\\\d+ bags?\\\\))?$", "m"))?.[1] ?? null;
    const lot = lotHeading.nextElementSibling;
    const persona = title.parentElement.querySelector(".chip")?.textContent.trim();
    const roaster = lot.querySelector(".text-muted")?.textContent.trim() ?? null;
    const headline = lot.querySelector(".font-bold")?.textContent.trim();
    const notes = [...lot.querySelectorAll(".chip")].map((c) => c.textContent.trim());
    const bags = [...document.querySelectorAll("dt")].find((d) => d.textContent.trim() === "Bags logged")?.nextElementSibling?.textContent.trim();
    const png = await new Promise((resolve) => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download) return click.call(this);
        HTMLAnchorElement.prototype.click = click;
        fetch(this.href).then((r) => r.blob()).then((blob) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.readAsDataURL(blob);
        });
      };
      button.click();
    });
    const origin = line("Top origin");
    const process = line("Top process");
    const detail = origin && headline.startsWith(origin + " / ") ? headline.slice(origin.length + 3) : origin ? null : headline;
    const variety = !detail ? null : process && detail.startsWith(process + ", ") ? detail.slice(process.length + 2) : detail === process ? null : process ? null : detail;
    return { persona, roaster, headline, origin, process, variety, family: line("Top flavor family"), notes, bags, png };
  })()`);
  if (
    !rewind?.persona ||
    !rewind.headline ||
    !rewind.notes.length ||
    !rewind.png
  ) {
    fail(`couldn't read the ${rewindYear} tasting card`);
  }
  writeFileSync(join(OUT_DIR, "rewind.png"), Buffer.from(rewind.png, "base64"));
  console.log("Saved rewind.png");

  const onHand = bags.filter((b) => b.state !== "empty");
  const mostRestedOpen = bags
    .filter((b) => b.state === "open" && b.days_rested !== null)
    .sort((a, b) => b.days_rested - a.days_rested)[0];
  const opened = bags
    .filter((b) => b.rest_at_open !== null)
    .map((b) => b.rest_at_open);
  const finished = bags
    .filter((b) => b.state === "empty" && b.days_open !== null)
    .map((b) => b.days_open);
  const median = (values) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  };
  const topRoasters = [...stats.roasters]
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);

  facts = {
    capturedOn: today,
    upNext: bagSummary(upNext),
    mostRestedOpen: mostRestedOpen ? bagSummary(mostRestedOpen) : null,
    history: {
      ...bagSummary(historyBag),
      daysFrozen: historyBag.days_frozen,
      lastFreeze: { start: lastFreeze.started_on, end: lastFreeze.ended_on },
      openedOn: historyBag.opened_on,
    },
    stats: {
      totalBags: bags.length,
      onHand: onHand.length,
      frozenOnHand: onHand.filter((b) => b.state === "frozen").length,
      topRoasters: topRoasters.map((r) => r.name),
      topRoastersBags: topRoasters.reduce((sum, r) => sum + r.total, 0),
      openedCount: opened.length,
      medianRestAtOpen: median(opened),
      finishedCount: finished.length,
      medianDaysToFinish: median(finished),
    },
    rewind: {
      year: rewindYear,
      persona: rewind.persona,
      roaster: rewind.roaster,
      headline: rewind.headline,
      origin: rewind.origin,
      process: rewind.process,
      variety: rewind.variety,
      family: rewind.family,
      notes: rewind.notes,
      bags: Number(rewind.bags?.replace(/\D/g, "")) || null,
    },
  };
} finally {
  browser.close();
}

writeFileSync(FACTS, `${JSON.stringify(facts, null, 2)}\n`);
console.log(`Saved ${FACTS}`);
