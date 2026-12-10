#!/bin/sh
set -eu
umask 077

case $LORAWAN_REGION in
    ''|*[!a-z0-9_]*) echo 'Invalid LORAWAN_REGION.' >&2; exit 1 ;;
esac
password=$(cat /run/secrets/gateway_bridge_password)
if [ "${#password}" -ne 64 ] || [ -n "$(printf '%s' "$password" | tr -d 'a-f0-9')" ]; then
    echo 'Invalid gateway bridge password format.' >&2
    exit 1
fi
cat > /run/bytecraft/bridge.toml <<TOML
[backend]
type = "semtech_udp"

[backend.semtech_udp]
udp_bind = "0.0.0.0:1700"

[integration]
marshaler = "protobuf"

[integration.mqtt]
event_topic_template = "$LORAWAN_REGION/gateway/{{ .GatewayID }}/event/{{ .EventType }}"
state_topic_template = "$LORAWAN_REGION/gateway/{{ .GatewayID }}/state/{{ .StateType }}"
command_topic_template = "$LORAWAN_REGION/gateway/{{ .GatewayID }}/command/#"

[integration.mqtt.auth]
type = "generic"

[integration.mqtt.auth.generic]
server = "tcp://mosquitto:1883"
username = "gateway-bridge"
password = "$password"
TOML
chown nobody:nogroup /run/bytecraft /run/bytecraft/bridge.toml
chmod 700 /run/bytecraft
exec su -s /bin/sh nobody -c 'exec chirpstack-gateway-bridge -c /run/bytecraft/bridge.toml'
