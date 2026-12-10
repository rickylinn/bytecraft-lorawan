#!/bin/sh
set -eu
umask 077
directory=${BYTECRAFT_SECRETS_DIR:-./secrets}
mkdir -p "$directory"

for name in postgres_password chirpstack_api_secret mqtt_password gateway_bridge_password; do
    file=$directory/$name
    if [ ! -f "$file" ]; then
        value=$(openssl rand -hex 32)
        (set -C; printf '%s\n' "$value" > "$file")
    fi
done
