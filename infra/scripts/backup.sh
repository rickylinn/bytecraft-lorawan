#!/bin/sh
# Online backup of a bundled installation (ADR 074). Pass the same Compose
# options you use for the installation, for example: sh infra/scripts/backup.sh
# -p bytecraft. The backup holds device keys and the deployment secrets: keep
# it encrypted, access-controlled and off the host.
set -eu
umask 077
options="$*"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target=${BYTECRAFT_BACKUP_DIR:-./backups}/$stamp
secrets=${BYTECRAFT_SECRETS_DIR:-./secrets}
mkdir -p "$target"

# shellcheck disable=SC2086
run() { docker compose $options "$@"; }

run exec -T postgres pg_dump -U chirpstack -d chirpstack --format custom > "$target/chirpstack.pgdump"
run exec -T redis sh -c 'redis-cli --rdb /tmp/bytecraft-backup.rdb >/dev/null && cat /tmp/bytecraft-backup.rdb && rm -f /tmp/bytecraft-backup.rdb' > "$target/redis.rdb"
run exec -T mosquitto tar -C /mosquitto/data -cf - . > "$target/mosquitto-data.tar"
mkdir "$target/secrets"
for name in postgres_password chirpstack_api_secret mqtt_password gateway_bridge_password; do
    cp "$secrets/$name" "$target/secrets/$name"
done
{
    echo "created=$stamp"
    echo "chirpstack=$(run exec -T chirpstack /usr/bin/chirpstack --version | tr -d '\r')"
    echo "postgres=$(run exec -T postgres postgres --version | tr -d '\r')"
    for service in api web; do
        echo "image.$service=$(docker inspect --format '{{.Config.Image}} {{.Image}}' "$(run ps -q "$service")")"
    done
} > "$target/manifest.txt"
(cd "$target" && find . -type f ! -name SHA256SUMS -exec sha256sum {} + > SHA256SUMS)
echo "$target"
