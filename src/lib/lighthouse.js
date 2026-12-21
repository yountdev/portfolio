// Plain JavaScript so the Lighthouse scripts in scripts/ can import it with Node

export const CATEGORIES = {
  performance: "Performance",
  accessibility: "Accessibility",
  "best-practices": "Best Practices",
  seo: "SEO",
};

/** @typedef {"fail" | "average" | "pass"} BandName */

/** @type {ReadonlyArray<{ name: BandName, min: number, max: number }>} */
export const BANDS = [
  { name: "fail", min: 0, max: 49 },
  { name: "average", min: 50, max: 89 },
  { name: "pass", min: 90, max: 100 },
];

/** @type {(score: number) => BandName} */
export const band = (score) =>
  BANDS.findLast((b) => score >= b.min)?.name ?? "fail";

// "https://lotlegends.us" -> "lotlegends.us/"; the query is kept so the outlier
// rerun loads the same page
export const pageKey = (url) => {
  const u = new URL(url);
  return `${u.host}${u.pathname}${u.search}`;
};

// Core Web Vitals thresholds from web.dev: good up to `good`, poor above `poor`
export const METRICS = {
  lcp: {
    label: "LCP",
    name: "Largest Contentful Paint",
    good: 2500,
    poor: 4000,
  },
  cls: { label: "CLS", name: "Cumulative Layout Shift", good: 0.1, poor: 0.25 },
  tbt: { label: "TBT", name: "Total Blocking Time", good: 200, poor: 600 },
};

/** @type {(id: keyof typeof METRICS, value: number) => BandName} */
export const metricBand = (id, value) =>
  value <= METRICS[id].good
    ? "pass"
    : value > METRICS[id].poor
      ? "fail"
      : "average";

/** @type {(id: keyof typeof METRICS, value: number) => string} */
export const formatMetric = (id, value) => {
  if (id === "lcp") return `${(value / 1000).toFixed(1)} s`;
  if (id === "cls") return value === 0 ? "0" : value.toFixed(2);
  return `${Math.round(value)} ms`;
};
