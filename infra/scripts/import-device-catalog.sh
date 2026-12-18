#!/bin/sh
# Imports the official ChirpStack device-profile catalog (real vendors,
# devices, codecs and global device profiles) into a running ByteCraft
# ChirpStack with ChirpStack's own `import-device-profiles` command (ADR 076).
# The catalog is fetched from GitHub at one pinned commit, checked, and only
# its vendors/ tree is copied in. The upstream placeholder "example-vendor"
# is left out. Re-running updates the same entries.
# Usage: sh import-device-catalog.sh <docker compose args>
# e.g.  sh infra/scripts/import-device-catalog.sh -p bytecraft-demo
set -eu
repo=https://github.com/chirpstack/chirpstack-device-profiles.git
commit=e526b617e4d6b25a8b5a7593d3d7143b4069484e

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT INT TERM
git -C "$work" init -q src
git -C "$work/src" fetch -q --depth 1 "$repo" "$commit"
git -C "$work/src" checkout -q FETCH_HEAD
[ "$(git -C "$work/src" rev-parse HEAD)" = "$commit" ] || {
    echo "Fetched catalog does not match the pinned commit." >&2
    exit 1
}
mkdir "$work/catalog"
cp -R "$work/src/vendors" "$work/catalog/vendors"
cp "$work/src/LICENSE" "$work/catalog/LICENSE"
rm -rf "$work/catalog/vendors/example-vendor"

docker compose "$@" exec -T chirpstack rm -rf /tmp/bytecraft-device-catalog
docker compose "$@" cp "$work/catalog" chirpstack:/tmp/bytecraft-device-catalog
docker compose "$@" exec -T chirpstack /bin/sh -c '
    /usr/bin/chirpstack -c /run/chirpstack import-device-profiles -d /tmp/bytecraft-device-catalog >/dev/null 2>&1 \
        || { rm -rf /tmp/bytecraft-device-catalog; echo "Device catalog import failed." >&2; exit 1; }
    rm -rf /tmp/bytecraft-device-catalog
'
echo "Device catalog imported: $(ls "$work/catalog/vendors" | wc -l | tr -d " ") vendors from chirpstack-device-profiles@$commit."
