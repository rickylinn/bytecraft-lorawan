#!/bin/sh
set -eu
umask 077

case $LORAWAN_REGION in
    ''|*[!a-z0-9_]*) echo 'Invalid LORAWAN_REGION.' >&2; exit 1 ;;
esac
source=/bytecraft/regions/region_"$LORAWAN_REGION".toml
if [ ! -r "$source" ]; then
    echo 'The selected upstream region file is missing.' >&2
    exit 1
fi

read_secret() {
    value=$(cat "/run/secrets/$1")
    if [ "${#value}" -ne 64 ] || [ -n "$(printf '%s' "$value" | tr -d 'a-f0-9')" ]; then
        echo "Invalid format for $1." >&2
        exit 1
    fi
    printf '%s' "$value"
}

database_password=$(read_secret postgres_password)
api_secret=$(read_secret chirpstack_api_secret)
mqtt_password=$(read_secret mqtt_password)
cat > /run/chirpstack/chirpstack.toml <<TOML
[postgresql]
dsn = "postgres://chirpstack:$database_password@postgres/chirpstack?sslmode=disable"

[redis]
servers = ["redis://redis/"]

[network]
enabled_regions = ["$LORAWAN_REGION"]

[api]
bind = "0.0.0.0:8080"
secret = "$api_secret"

[integration]
enabled = ["mqtt"]

[integration.mqtt]
server = "tcp://mosquitto:1883/"
username = "chirpstack"
password = "$mqtt_password"
TOML

awk '
    BEGIN { getline password < "/run/secrets/mqtt_password" }
    /^[[:space:]]*\[/ {
        mqtt = ($0 ~ /^[[:space:]]*\[regions\.gateway\.backend\.mqtt\][[:space:]]*$/)
    }
    mqtt && /^[[:space:]]*server[[:space:]]*=/ { print "server = \"tcp://mosquitto:1883\""; server = 1; next }
    mqtt && /^[[:space:]]*username[[:space:]]*=/ { print "username = \"chirpstack\""; user = 1; next }
    mqtt && /^[[:space:]]*password[[:space:]]*=/ { print "password = \"" password "\""; secret = 1; next }
    { print }
    END { if (!server || !user || !secret) exit 1 }
' "$source" > /run/chirpstack/region.toml
chown nobody:nogroup /run/chirpstack /run/chirpstack/*.toml
chmod 700 /run/chirpstack
exec su -s /bin/sh nobody -c 'exec /usr/bin/chirpstack -c /run/chirpstack'
