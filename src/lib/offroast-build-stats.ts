import facts from "../data/offroast.json";

const REPO = "yountdev/offroast";
const API = `https://api.github.com/repos/${REPO}`;

export interface BuildStats {
  tests: number;
  commits: number;
  migrations: number;
}

const headers: Record<string, string> = {
  Accept: "application/vnd.github+json",
  ...(process.env.GITHUB_TOKEN
    ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
    : {}),
};

async function commitCount(): Promise<number | null> {
  const res = await fetch(`${API}/commits?per_page=1`, { headers });
  if (!res.ok) return null;
  const last = res.headers.get("link")?.match(/[?&]page=(\d+)>; rel="last"/);
  return last ? Number(last[1]) : (await res.json()).length;
}

async function migrationCount(): Promise<number | null> {
  const res = await fetch(`${API}/contents/migrations`, { headers });
  if (!res.ok) return null;
  const files = (await res.json()) as { name: string }[];
  return files.filter((f) => f.name.endsWith(".sql")).length;
}

// Commits and migrations come from GitHub on every build. The test count needs the suite to
// run, so it comes from the last screenshot capture. Any failed request keeps that capture's value.
let statsPromise: Promise<BuildStats> | undefined;

export function loadBuildStats(): Promise<BuildStats> {
  statsPromise ??= Promise.all([
    commitCount().catch(() => null),
    migrationCount().catch(() => null),
  ]).then(([commits, migrations]) => ({
    tests: facts.build.tests,
    commits: commits ?? facts.build.commits,
    migrations: migrations ?? facts.build.migrations,
  }));
  return statsPromise;
}
