import { getCollection } from "astro:content";

// Visible projects, most important first; unranked ones fall back to newest-first
export async function getVisibleProjects() {
  return (await getCollection("projects"))
    .filter((p) => !p.data.hidden)
    .sort(
      (a, b) =>
        (a.data.rank ?? Infinity) - (b.data.rank ?? Infinity) ||
        b.data.year - a.data.year,
    );
}

// Visible projects that are still online, for uptime and Lighthouse tracking
export async function getMonitoredProjects() {
  return (await getVisibleProjects()).filter((p) => !p.data.archived);
}

export const twoDigits = (n: number) => String(n).padStart(2, "0");
