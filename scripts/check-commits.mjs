import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Usage:
//   node scripts/check-commits.mjs [range]      check commits in a git range (default HEAD~1..HEAD)
//   node scripts/check-commits.mjs --file PATH  check one message file (commit-msg hook)
const pattern =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w./-]+\))?!?: \S.*/;
const ignored = /^(Merge|Revert "|fixup! |squash! )/;

const args = process.argv.slice(2);
let subjects;
if (args[0] === "--file") {
  const first = readFileSync(args[1], "utf8")
    .split("\n")
    .find((l) => l.trim() && !l.startsWith("#"));
  subjects = first ? [first] : [];
} else {
  subjects = execFileSync(
    "git",
    ["log", "--no-merges", "--format=%h %s", args[0] || "HEAD~1..HEAD"],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(line.indexOf(" ") + 1));
}

const bad = subjects.filter((s) => !ignored.test(s) && !pattern.test(s));

if (bad.length) {
  console.error("Commit message must follow Conventional Commits:");
  console.error("  type(scope): subject   e.g. feat(ui): add dark mode");
  console.error(
    "  types: feat fix docs style refactor perf test build ci chore revert",
  );
  for (const s of bad) console.error(`  got: ${s}`);
  process.exit(1);
}
console.log(
  `${subjects.length} commit message(s) follow Conventional Commits.`,
);
