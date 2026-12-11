#!/bin/sh
# Disposable upgrade, rollback and restore rehearsal (ADR 074). Installs the
# previous release in a new project, adds data, backs it up, upgrades to the
# images built by build-release.sh, rolls back, then restores the backup into
# a second new project. Removes only the projects, volumes, worktree and image
# tags it created. Usage: sh infra/scripts/rehearse-upgrade.sh <previous commit>
set -eu
umask 077
cd "$(dirname "$0")/../.."
previous=$(git rev-parse --verify "${1:?Give the previous release commit}^{commit}")
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json)
for target in api web; do
    docker image inspect "bytecraft-$target:$version" >/dev/null ||
        { echo "Build bytecraft-$target:$version with build-release.sh first." >&2; exit 1; }
done

work=$(mktemp -d)
suffix=$(openssl rand -hex 4)
project=bytecraft-rehearsal-$suffix
restored=bytecraft-rehearsal-restore-$suffix
port=$(node -e 'const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); })')
origin=http://127.0.0.1:$port
export LORAWAN_REGION=eu868
export BYTECRAFT_WEB_BIND=127.0.0.1:$port
export BYTECRAFT_PUBLIC_ORIGIN=$origin

old() {
    docker compose -p "$project" -f "$work/previous.yaml" "$@"
}
new() {
    BYTECRAFT_SECRETS_DIR=$work/secrets BYTECRAFT_IMAGE_TAG=$version \
        docker compose -p "$project" -f compose.yaml "$@"
}
restore_project() {
    BYTECRAFT_SECRETS_DIR=$work/restored-secrets BYTECRAFT_IMAGE_TAG=$version \
        docker compose -p "$restored" -f compose.yaml "$@"
}
cleanup() {
    result=$?
    restore_project down --volumes >/dev/null 2>&1 || true
    new down --volumes >/dev/null 2>&1 || true
    old down --volumes >/dev/null 2>&1 || true
    git worktree remove --force "$work/previous" >/dev/null 2>&1 || true
    docker image rm bytecraft-api:rehearsal-previous bytecraft-web:rehearsal-previous >/dev/null 2>&1 || true
    rm -rf -- "$work"
    exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

step() { printf '\n== %s\n' "$1"; }
ready() { curl -fsS --retry 60 --retry-delay 2 --retry-all-errors "$origin/health/ready" >/dev/null; }
# Signs in as the fresh installation's upstream administrator and either adds
# or checks one application, printing only names and counts.
check() {
    node - "$origin" "$1" "rehearsal-$suffix" <<'NODE'
const [origin, mode, name] = process.argv.slice(2);
const json = { "content-type": "application/json", origin };
const login = await fetch(`${origin}/api/v1/auth/login`, {
  method: "POST", headers: json, body: JSON.stringify({ email: "admin", password: "admin" }),
});
if (!login.ok) throw new Error(`login ${login.status}`);
const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const get = async (path) => (await fetch(origin + path, { headers: { cookie } })).json();
const { session } = await get("/api/v1/auth/me");
const tenant = (await get("/api/v1/tenants?limit=10")).items[0].id;
const list = `/api/v1/tenants/${tenant}/applications`;
if (mode === "seed") {
  const created = await fetch(origin + list, {
    method: "POST",
    headers: { ...json, cookie, "x-csrf-token": session.csrfToken },
    body: JSON.stringify({ name, description: "upgrade rehearsal", tags: {} }),
  });
  if (created.status !== 201) throw new Error(`create ${created.status}`);
}
const found = (await get(`${list}?limit=100`)).items.filter((a) => a.name === name).length;
console.log(`${mode}: application present ${found === 1}`);
if (found !== 1) process.exit(1);
NODE
}
labels() {
    for service in api web; do
        printf '%s %s\n' "$service" "$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}} {{.Config.Image}}' "$("$@" ps -q "$service")")"
    done
}

step "Previous release $previous"
# The previous release's Dockerfile copies files with their checkout modes,
# so its checkout must use ordinary permissions.
(umask 022 && git worktree add --detach "$work/previous" "$previous" >/dev/null)
for target in api web; do
    docker build -q --target "$target" -t "bytecraft-$target:rehearsal-previous" "$work/previous" >/dev/null
done
BYTECRAFT_SECRETS_DIR=$work/secrets sh infra/scripts/init-bundled.sh
# An override file would drop the ports and dependencies that the previous
# release's services inherit through `extends`, so render its configuration
# once and swap only the two image tags.
BYTECRAFT_SECRETS_DIR=$work/secrets docker compose -p "$project" -f "$work/previous/compose.yaml" config |
    sed -e 's/image: bytecraft-api:local$/image: bytecraft-api:rehearsal-previous/' \
        -e 's/image: bytecraft-web:local$/image: bytecraft-web:rehearsal-previous/' > "$work/previous.yaml"
grep -q 'image: bytecraft-web:rehearsal-previous' "$work/previous.yaml"
old up -d --wait --quiet-pull
ready
labels old
check seed

step "Backup"
backup=$(BYTECRAFT_SECRETS_DIR=$work/secrets BYTECRAFT_BACKUP_DIR=$work/backups \
    sh infra/scripts/backup.sh -p "$project" -f "$work/previous.yaml")
ls "$backup"

step "Upgrade to $version"
new up -d --wait
ready
labels new
check verify

step "Rollback to the previous release"
old up -d --wait
ready
labels old
check verify

step "Restore the backup into a new installation of $version"
old down >/dev/null
BYTECRAFT_SECRETS_DIR=$work/restored-secrets BYTECRAFT_IMAGE_TAG=$version sh infra/scripts/restore.sh "$backup" -p "$restored" -f compose.yaml
ready
labels restore_project
check verify
step "Rehearsal passed"
