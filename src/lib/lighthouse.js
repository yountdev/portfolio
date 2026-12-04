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

// "https://lotlegends.us" -> "lotlegends.us/"
export const pageKey = (url) => {
  const u = new URL(url);
  return `${u.host}${u.pathname}`;
};
