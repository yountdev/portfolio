#!/usr/bin/env bash
# Serves Off Roast (checked out at OFFROAST_DIR) on a throwaway local copy of the newest
# nightly backup, then captures the case study screenshots and facts.
#
# Needs CLOUDFLARE_API_TOKEN (R2 read) and CLOUDFLARE_ACCOUNT_ID, or BACKUP_FILE to skip
# the download. CHROME overrides the browser path. The phone screenshots are framed with
# frames-cli (https://github.com/viticci/frames-cli), so the frames command and its device
# assets must be installed; FRAMES_ASSETS and FRAMES_BIN override their defaults.
set -euo pipefail

: "${OFFROAST_DIR:?Set OFFROAST_DIR to an Off Roast checkout with dependencies installed}"
frames_bin=${FRAMES_BIN:-frames}
if ! command -v "$frames_bin" >/dev/null 2>&1; then
  echo "Install the frames CLI from https://github.com/viticci/frames-cli and its device assets first." >&2
  exit 1
fi
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
port=${PORT:-8799}
work=$(mktemp -d)
server_pid=

cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

backup=${BACKUP_FILE:-$work/backup.json}
[ -n "${BACKUP_FILE:-}" ] || node "$here/download-backup.mjs" "$backup"

cd "$OFFROAST_DIR"
export WRANGLER_SEND_METRICS=false
state="$work/state"

node scripts/restore/backup-to-sql.mjs "$backup" > "$work/restore.sql"
npx wrangler d1 migrations apply DB --local --persist-to "$state" > /dev/null
npx wrangler d1 execute DB --local --persist-to "$state" --file "$work/restore.sql" > /dev/null

# A bearer session for the JSON API, stored the way Off Roast stores them: base64url SHA-256.
token=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))')
token_hash=$(node -e 'console.log(require("node:crypto").createHash("sha256").update(process.argv[1]).digest("base64url"))' "$token")
npx wrangler d1 execute DB --local --persist-to "$state" --command \
  "INSERT INTO sessions (id_hash, method, created_at, expires_at, kind, label) VALUES ('$token_hash', 'passkey', strftime('%Y-%m-%dT%H:%M:%fZ'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day'), 'bearer', 'Case study screenshots')" > /dev/null

printf 'ORIGIN=http://localhost:%s\nRP_ID=localhost\nDEV_BYPASS_AUTH=1\n' "$port" > "$work/dev.vars"
npx astro build > /dev/null
npx wrangler dev --persist-to "$state" --port "$port" --env-file "$work/dev.vars" \
  --infer-origin-from-routes=false > "$work/server.log" 2>&1 < /dev/null &
server_pid=$!

for _ in $(seq 1 60); do
  curl -sf -o /dev/null "http://localhost:$port/" && break
  sleep 1
done
if ! curl -sf -o /dev/null "http://localhost:$port/"; then
  cat "$work/server.log"
  echo "Off Roast didn't start." >&2
  exit 1
fi

if [ -n "${SERVE_ONLY:-}" ]; then
  echo "Serving Off Roast on a copy of the backup at http://localhost:$port/ (Ctrl+C stops it and deletes the copy)"
  wait "$server_pid"
  exit 0
fi

BASE="http://localhost:$port" TOKEN="$token" SCRATCH="$work" \
  OUT_DIR="$root/src/assets/offroast" FACTS="$root/src/data/offroast.json" \
  node "$here/capture.mjs"

# Put the two phone captures in Apple's iPhone Air bezel.
framed="$work/framed"
mkdir -p "$framed"
for shot in mobile history; do
  src="$root/src/assets/offroast/$shot.png"
  framed_path=$("$frames_bin" --json frame -c "${FRAMES_COLOR:-Black}" -o "$framed" "$src" |
    node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const r = JSON.parse(s); if (r.error) throw new Error(r.error); process.stdout.write(r.output); });')
  mv "$framed_path" "$src"
  echo "Framed $shot.png"
done
