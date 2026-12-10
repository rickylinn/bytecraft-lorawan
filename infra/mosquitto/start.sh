#!/bin/sh
set -eu
umask 077

printf 'chirpstack:%s\ngateway-bridge:%s\n' \
    "$(cat /run/secrets/mqtt_password)" "$(cat /run/secrets/gateway_bridge_password)" \
    > /run/bytecraft/passwords
mosquitto_passwd -U /run/bytecraft/passwords
cat > /run/bytecraft/acl <<'ACL'
user chirpstack
topic readwrite #

user gateway-bridge
topic write +/gateway/+/event/+
topic write +/gateway/+/state/+
topic read +/gateway/+/command/#
ACL
cat > /run/bytecraft/mosquitto.conf <<'CONF'
user mosquitto
listener 1883
allow_anonymous false
password_file /run/bytecraft/passwords
acl_file /run/bytecraft/acl
persistence true
persistence_location /mosquitto/data/
CONF
chown -R mosquitto:mosquitto /run/bytecraft
chown mosquitto:mosquitto /mosquitto/data
exec mosquitto -c /run/bytecraft/mosquitto.conf
