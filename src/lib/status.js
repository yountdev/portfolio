// Plain JavaScript so scripts/status-check.mjs can import it directly with Node

import tls from "node:tls";
import { pageKey } from "./lighthouse.js";

/** @typedef {"pass" | "average" | "fail"} StatusBand */

/**
 * @typedef {Object} SiteCheck
 * @property {boolean} ok
 * @property {number | null} status
 * @property {number | null} latencyMs
 * @property {string | null} tlsVersion
 * @property {boolean} certValid
 * @property {string | null} certValidTo
 * @property {number | null} certDaysLeft
 * @property {string | null} certIssuer
 * @property {boolean} retried
 * @property {string | null} error
 */

export const siteKey = pageKey;

export const CERT_WARN_DAYS = 14;

/** @type {(daysLeft: number | null, valid: boolean) => StatusBand} */
export function certBand(daysLeft, valid) {
  if (!valid || typeof daysLeft !== "number" || daysLeft < 0) return "fail";
  if (daysLeft < CERT_WARN_DAYS) return "average";
  return "pass";
}

/** @type {(check: SiteCheck) => StatusBand} */
export function checkBand(check) {
  if (!check.ok) return "fail";
  if (!check.certValid) return "fail";
  if (
    typeof check.certDaysLeft === "number" &&
    check.certDaysLeft < CERT_WARN_DAYS
  ) {
    return "average";
  }
  return "pass";
}

/** @type {(pct: number) => StatusBand} */
export function uptimeBand(pct) {
  if (pct >= 99) return "pass";
  if (pct >= 95) return "average";
  return "fail";
}

/**
 * Inspect TLS protocol and leaf certificate via node:tls.
 * @param {string} hostname
 * @param {number} [port=443]
 * @param {number} [timeoutMs=8000]
 */
export function inspectTls(hostname, port = 443, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const empty = {
      tlsVersion: null,
      certValid: false,
      certValidTo: null,
      certDaysLeft: null,
      certIssuer: null,
    };

    let socket;
    try {
      socket = tls.connect(
        {
          host: hostname,
          port,
          servername: hostname,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        () => {
          const protocol = socket.getProtocol() ?? null;
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized === true;

          let certValidTo = null;
          let certDaysLeft = null;
          let certIssuer = null;
          let notExpired = false;

          if (cert && typeof cert.valid_to === "string") {
            const expiry = new Date(cert.valid_to);
            if (!Number.isNaN(expiry.getTime())) {
              const remainingMs = expiry.getTime() - Date.now();
              notExpired = remainingMs > 0;
              certValidTo = expiry.toISOString();
              certDaysLeft = Math.floor(remainingMs / 86_400_000);
            }
          }

          if (cert?.issuer) {
            const org = Array.isArray(cert.issuer.O)
              ? cert.issuer.O[0]
              : cert.issuer.O;
            const cn = Array.isArray(cert.issuer.CN)
              ? cert.issuer.CN[0]
              : cert.issuer.CN;
            certIssuer = org || cn || null;
          }

          socket.end();
          done({
            tlsVersion: protocol,
            certValid: authorized && notExpired,
            certValidTo,
            certDaysLeft,
            certIssuer,
          });
        },
      );
    } catch {
      done(empty);
      return;
    }

    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      done(empty);
    });
    socket.on("error", () => {
      socket.destroy();
      done(empty);
    });
  });
}

/**
 * Run a single HTTP GET probe with timeout.
 * @param {string} url
 * @param {number} timeoutMs
 */
async function singleHttpProbe(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent":
          "yount.dev-status-monitor/1.0 (+https://yount.dev/status)",
      },
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    await res.body?.cancel().catch(() => {});
    const ok = res.status >= 200 && res.status < 400;
    return {
      ok,
      status: res.status,
      latencyMs,
      finalUrl: res.url || url,
      error: ok ? null : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      latencyMs: null,
      finalUrl: url,
      error: err instanceof Error ? err.message : "Request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probe HTTP availability, TTFB latency, and TLS certificate for one URL.
 * Retries once on failure to avoid transient network hiccups.
 * @param {string} url
 * @param {{ timeoutMs?: number, retryDelayMs?: number }} [options]
 * @returns {Promise<SiteCheck>}
 */
export async function probeSite(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retryDelayMs = options.retryDelayMs ?? 1500;

  let retried = false;
  let http = await singleHttpProbe(url, timeoutMs);

  if (!http.ok) {
    retried = true;
    await new Promise((r) => setTimeout(r, retryDelayMs));
    http = await singleHttpProbe(url, timeoutMs);
  }

  let tlsInfo = {
    tlsVersion: null,
    certValid: false,
    certValidTo: null,
    certDaysLeft: null,
    certIssuer: null,
  };

  try {
    const target = new URL(http.finalUrl || url);
    if (target.protocol === "https:") {
      const port = target.port ? Number(target.port) : 443;
      tlsInfo = await inspectTls(target.hostname, port, timeoutMs);
    }
  } catch {
    // Keep empty TLS info
  }

  return {
    ok: http.ok,
    status: http.status,
    latencyMs: http.latencyMs,
    ...tlsInfo,
    retried,
    error: http.error,
  };
}
