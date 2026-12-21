import facts from "../data/offroast.json";

import { commitCount, migrationCount } from "./github-stats";

const REPO = "yountdev/offroast";

export interface BuildStats {
  tests: number;
  commits: number;
  migrations: number;
}

// Commits and migrations come from GitHub on every build. The test count needs the suite to
// run, so it comes from the last screenshot capture. Any failed request keeps that capture's value.
let statsPromise: Promise<BuildStats> | undefined;

export function loadBuildStats(): Promise<BuildStats> {
  statsPromise ??= Promise.all([
    commitCount(REPO).catch(() => null),
    migrationCount(REPO).catch(() => null),
  ]).then(([commits, migrations]) => ({
    tests: facts.build.tests,
    commits: commits ?? facts.build.commits,
    migrations: migrations ?? facts.build.migrations,
  }));
  return statsPromise;
}
