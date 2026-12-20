import facts from "../data/offroast.json";

const WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

export const count = (n: number) => WORDS[n] ?? String(n);

export const plural = (n: number, noun: string) =>
  `${count(n)} ${noun}${n === 1 ? "" : "s"}`;

export const list = (items: readonly string[]) =>
  items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

export const monthYear = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

// Origin "Colombia", process "Washed" and variety "Gesha" read as "a washed Gesha from Colombia".
export function lotPhrase(lot: {
  origin: string | null;
  process: string | null;
  variety: string | null;
}) {
  const kind =
    [lot.process?.toLowerCase(), lot.variety ?? (lot.process ? "coffee" : null)]
      .filter(Boolean)
      .join(" ") || "coffee";
  return `a ${kind}${lot.origin ? ` from ${lot.origin}` : ""}`;
}

const { stats } = facts;

// Most bags came over from the spreadsheet without an opening date. Once most have one,
// the case study quotes the medians instead.
export const fewOpeningDates = stats.openedCount < stats.totalBags / 2;

export { facts };
