const headers: Record<string, string> = {
  Accept: "application/vnd.github+json",
  ...(process.env.GITHUB_TOKEN
    ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
    : {}),
};

const api = (repo: string) => `https://api.github.com/repos/${repo}`;

// Commits on the default branch, optionally only those after an ISO date.
export async function commitCount(
  repo: string,
  since?: string,
): Promise<number | null> {
  const query = `per_page=1${since ? `&since=${since}` : ""}`;
  const res = await fetch(`${api(repo)}/commits?${query}`, { headers });
  if (!res.ok) return null;
  const last = res.headers.get("link")?.match(/[?&]page=(\d+)>; rel="last"/);
  return last ? Number(last[1]) : (await res.json()).length;
}

export async function migrationCount(repo: string): Promise<number | null> {
  const res = await fetch(`${api(repo)}/contents/migrations`, { headers });
  if (!res.ok) return null;
  const files = (await res.json()) as { name: string }[];
  return files.filter((f) => f.name.endsWith(".sql")).length;
}
