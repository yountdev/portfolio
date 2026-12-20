// Captures the Off Roast case study screenshots and the facts its text quotes, from a local
// Off Roast server signed in through the dev bypass. Run by run.sh, which sets the env below.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { BASE, TOKEN, OUT_DIR, FACTS, SCRATCH, OFFROAST_DIR } = process.env;
for (const [name, value] of Object.entries({
  BASE,
  TOKEN,
  OUT_DIR,
  FACTS,
  OFFROAST_DIR,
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

const LANDING_URL = process.env.LANDING_URL ?? "https://offroast.app/";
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
  const media = (reducedMotion) =>
    send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: "light" },
        {
          name: "prefers-reduced-motion",
          value: reducedMotion ? "reduce" : "no-preference",
        },
      ],
    });
  await media(true);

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
    media,
    async open(
      path,
      { width, height, mobile },
      { public: isPublic = false } = {},
    ) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile,
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
      await send("Page.navigate", {
        url: isPublic ? path : `${BASE}${path}`,
      });
      for (let i = 0; i < 100; i++) {
        await sleep(100);
        if ((await evaluate("document.readyState")) === "complete") break;
      }
      await evaluate("document.fonts.ready.then(() => true)");
      await sleep(800);
      if (
        !isPublic &&
        (await evaluate(
          `!!document.querySelector('a[href="/login"], a[href^="/login?"]')`,
        ))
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
    async mouse(type, x, y) {
      await send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: "left",
        buttons: type === "mousePressed" || type === "mouseMoved" ? 1 : 0,
        clickCount: 1,
        pointerType: "mouse",
      });
    },
    async escape() {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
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
  await browser.shoot("queue.png");

  await browser.open("/", PHONE);
  await browser.shoot("mobile.png");

  // The public landing page, for the homepage card and the case study hero.
  await browser.open(
    LANDING_URL,
    { width: 1440, height: 900, mobile: false },
    { public: true },
  );
  await browser.shoot("landing.png");

  // Picks up the Up next bag and holds it over the column it would move to, then cancels
  // with Escape. Nothing is dropped, and this only ever runs against the local copy.
  const dragTo = { frozen: "sealed", sealed: "open" }[upNext.state];
  if (!dragTo) fail(`no Board move to show for a ${upNext.state} Up next bag`);
  // The drag tilt follows pointer speed and is off under reduced motion.
  await browser.media(false);
  await browser.open("/board", DESKTOP);
  const path = await browser.evaluate(`(() => {
    const card = document.querySelector('[data-board-card] a[href="/bags/${upNext.id}"]')?.closest("[data-board-card]");
    const column = document.querySelector('[data-board-column="${dragTo}"]');
    if (!card || !column) return null;
    const from = card.getBoundingClientRect();
    const to = column.getBoundingClientRect();
    const x = from.left + from.width * 0.75;
    const y = from.top + 22;
    return { x, y, tx: to.left + to.width * 0.5 + 60, ty: to.top + 170 };
  })()`);
  if (!path)
    fail(`the Board has no card for bag ${upNext.id} or no ${dragTo} column`);
  await browser.mouse("mouseMoved", path.x, path.y);
  await browser.mouse("mousePressed", path.x, path.y);
  // Lift the card, settle over the target so the drop slot opens, then swing back in at
  // speed so the card tilts, and freeze the page's animation loop on that frame.
  const lead = { x: path.tx + 100, y: path.ty };
  for (let step = 1; step <= 20; step++) {
    const k = step / 20;
    await browser.mouse(
      "mouseMoved",
      path.x + (lead.x - path.x) * k,
      path.y + (lead.y - path.y) * k,
    );
    await sleep(20);
  }
  await sleep(400);
  for (let step = 1; step <= 8; step++) {
    await browser.mouse("mouseMoved", lead.x - (100 * step) / 8, lead.y);
    await sleep(16);
  }
  const drag = await browser.evaluate(`(() => {
    window.__raf = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    if (!document.body.classList.contains("board-is-dragging")) return null;
    const tilt = Number(document.querySelector(".board-drag-ghost")?.style.transform.match(/rotate\\((-?[\\d.]+)deg\\)/)?.[1] ?? 0);
    return { action: document.querySelector(".board-drop-slot")?.textContent.trim() || null, tilt };
  })()`);
  const dropAction = drag?.action;
  const restore = () =>
    browser.evaluate("window.requestAnimationFrame = window.__raf; true");
  if (!dropAction) {
    await restore();
    await browser.escape();
    fail("the Board drag didn't start");
  }
  if (Math.abs(drag.tilt) < 1)
    console.warn(`The drag tilt was only ${drag.tilt}°`);
  await browser.shoot("board.png");
  await restore();
  await browser.escape();
  await sleep(600);
  await browser.media(true);
  if (
    await browser.evaluate(
      `document.body.classList.contains("board-is-dragging")`,
    )
  ) {
    fail("the Board drag didn't cancel");
  }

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

  // The Coffees and Flavors sections, which have the most to look at. Spending stays out.
  await browser.open("/stats", DESKTOP);
  const statsFramed = await browser.evaluate(`(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Coffees");
    if (!heading) return false;
    const header = document.querySelector("[data-site-header]");
    const sticky = header && ["sticky", "fixed"].includes(getComputedStyle(header).position) ? header.offsetHeight : 0;
    scrollTo(0, heading.getBoundingClientRect().top + scrollY - sticky - 32);
    return true;
  })()`);
  if (!statsFramed) fail("the Stats page has no Coffees section");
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

  // Counted the way the Stats page counts: every bag, and a bag with two processes, varieties
  // or notes in a family counts once for each.
  const leader = (names) => {
    const counts = new Map();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    const [name, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
    return name ? { name, bags: count } : null;
  };
  const familyLabels = Object.fromEntries(
    [
      ...(readFileSync(join(OFFROAST_DIR, "src/lib/ui.ts"), "utf8")
        .match(/FAMILY_LABEL[^{]*{([^}]*)}/)?.[1]
        .matchAll(/(\w+):\s*"([^"]+)"/g) ?? []),
    ].map((m) => [m[1], m[2]]),
  );
  if (!Object.keys(familyLabels).length)
    fail("couldn't read Off Roast's flavor family labels");
  const topFamily = leader(
    bags.flatMap((b) => [
      ...new Set(b.tasting_notes.map((n) => n.family).filter(Boolean)),
    ]),
  );
  const coffees = {
    origin: leader(bags.map((b) => b.origin?.name).filter(Boolean)),
    process: leader(
      bags.flatMap((b) => [...new Set(b.processing.map((p) => p.name))]),
    ),
    variety: leader(
      bags.flatMap((b) => [...new Set(b.varietals.map((v) => v.name))]),
    ),
    family: topFamily
      ? {
          name:
            familyLabels[topFamily.name] ??
            fail(`no label for the ${topFamily.name} family`),
          bags: topFamily.bags,
        }
      : null,
  };
  if (Object.values(coffees).some((v) => !v))
    fail(
      "couldn't work out the top origin, process, variety and flavor family",
    );

  facts = {
    capturedOn: today,
    upNext: bagSummary(upNext),
    board: { from: upNext.state, to: dragTo, action: dropAction },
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
      ...coffees,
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
