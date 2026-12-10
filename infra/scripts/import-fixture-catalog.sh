#!/bin/sh
# Imports the fictional fixture catalog (vendors, devices, global device
# profiles) into a running Bytecraft ChirpStack with ChirpStack's own
# `import-device-profiles` command (ADR 051). For disposable test stacks and
# the local demo only. Usage: sh import-fixture-catalog.sh <docker compose args>
# e.g.  sh infra/scripts/import-fixture-catalog.sh -p bytecraft-demo
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
docker compose "$@" exec -T chirpstack rm -rf /tmp/bytecraft-catalog
docker compose "$@" cp "$root/infra/chirpstack/fixture-catalog" chirpstack:/tmp/bytecraft-catalog
docker compose "$@" exec -T chirpstack /bin/sh -c '
    /usr/bin/chirpstack -c /run/chirpstack import-device-profiles -d /tmp/bytecraft-catalog >/dev/null 2>&1 \
        || { echo "Catalog import failed." >&2; exit 1; }
    rm -rf /tmp/bytecraft-catalog
'
echo "Fixture catalog imported."
