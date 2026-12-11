#!/bin/sh
# Restores a backup made by backup.sh into a bundled installation whose
# volumes are new and empty (ADR 074). Usage:
#   sh infra/scripts/restore.sh <backup directory> [Compose options]
# BYTECRAFT_SECRETS_DIR must not yet contain secrets: the backed-up ones are
# restored first, because ChirpStack API keys are signed with its API secret.
set -eu
umask 077
source=$1
shift
options="$*"
secrets=${BYTECRAFT_SECRETS_DIR:-./secrets}
(cd "$source" && sha256sum -c --quiet SHA256SUMS)

# shellcheck disable=SC2086
run() { docker compose $options "$@"; }

if [ -n "$(run ps -q chirpstack 2>/dev/null)" ]; then
    echo "Stop the installation and remove its volumes before restoring into it." >&2
    exit 1
fi
mkdir -p "$secrets"
for name in postgres_password chirpstack_api_secret mqtt_password gateway_bridge_password; do
    if [ -e "$secrets/$name" ]; then
        echo "$secrets/$name exists; restore into an empty secrets directory." >&2
        exit 1
    fi
    cp "$source/secrets/$name" "$secrets/$name"
done

run up -d --wait postgres mosquitto
run exec -T postgres pg_restore -U chirpstack -d chirpstack --clean --if-exists --no-owner --exit-on-error < "$source/chirpstack.pgdump"
run exec -T mosquitto sh -c 'tar -C /mosquitto/data -xf - && chown -R mosquitto:mosquitto /mosquitto/data' < "$source/mosquitto-data.tar"
# With append-only files on, Redis ignores a snapshot in an empty volume. Load
# it with them off, switch them on so Redis writes them from memory, then
# start the service normally.
run create redis
docker cp "$source/redis.rdb" "$(run ps -aq redis):/data/dump.rdb"
run run --rm --no-deps --entrypoint chown redis redis:redis /data/dump.rdb
loader=$(run run -d --no-deps redis redis-server --appendonly no)
persistence() { docker exec "$loader" redis-cli info persistence 2>/dev/null | tr -d '\r'; }
wait_for() {
    attempts=0
    until persistence | grep -q "$1" && persistence | grep -q "${2:-$1}"; do
        attempts=$((attempts + 1))
        if [ "$attempts" -gt 120 ]; then echo "Redis did not finish loading." >&2; exit 1; fi
        sleep 1
    done
}
wait_for '^loading:0'
docker exec "$loader" redis-cli config set appendonly yes >/dev/null
wait_for '^aof_rewrite_in_progress:0' '^aof_rewrite_scheduled:0'
docker rm -f "$loader" >/dev/null
run up -d --wait
echo "Restored $source"
