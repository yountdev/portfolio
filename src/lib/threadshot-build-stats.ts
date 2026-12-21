import facts from "../data/threadshot.json";
import { commitCount, migrationCount } from "./github-stats";
import type { BuildStats } from "./offroast-build-stats";

const REPO = "yountdev/threadshot";
// The day I revived shareddit; earlier commits are Logan Kuzyk's.
const REVIVED_ON = "2026-10-30T00:00:00Z";

// Commits and migrations come from GitHub on every build. The test count needs the suite to
// run, so it comes from the last capture. Any failed request keeps that capture's value.
let statsPromise: Promise<BuildStats> | undefined;

export function loadThreadshotStats(): Promise<BuildStats> {
  statsPromise ??= Promise.all([
    commitCount(REPO, REVIVED_ON).catch(() => null),
    migrationCount(REPO).catch(() => null),
  ]).then(([commits, migrations]) => ({
    tests: facts.build.tests,
    commits: commits ?? facts.build.commits,
    migrations: migrations ?? facts.build.migrations,
  }));
  return statsPromise;
}
