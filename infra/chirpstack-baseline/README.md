# Disposable ChirpStack fixture

From the Bytecraft repository root, set `CHIRPSTACK_SOURCE` to the extracted upstream commit recorded in [CHIRPSTACK_API](../../docs/CHIRPSTACK_API.md). Set `bytecraft_project` to a unique Compose project name. The example EU868 configuration exercises startup without radio hardware. It is a test fixture.

```sh
umask 077
bytecraft_project="bytecraft-baseline-$(openssl rand -hex 4)"
bytecraft_fixture="$(mktemp -d)"
mkdir "$bytecraft_fixture/config"
printf 'BYTECRAFT_BASELINE_CONFIG=%s/config\nBYTECRAFT_BASELINE_DB_PASSWORD=%s\n' \
  "$bytecraft_fixture" "$(openssl rand -hex 24)" > "$bytecraft_fixture/compose.env"

sed 's,tcp://localhost:1883,tcp://mosquitto:1883,g' \
  "$CHIRPSTACK_SOURCE/chirpstack/configuration/region_eu868.toml" \
  > "$bytecraft_fixture/config/region_eu868.toml"

(
  . "$bytecraft_fixture/compose.env"
  cat > "$bytecraft_fixture/config/chirpstack.toml" <<TOML
[postgresql]
dsn = "postgres://chirpstack:$BYTECRAFT_BASELINE_DB_PASSWORD@postgres/chirpstack?sslmode=disable"

[redis]
servers = ["redis://redis/"]

[network]
enabled_regions = ["eu868"]

[api]
bind = "0.0.0.0:8080"
secret = "$(openssl rand -hex 32)"

[integration]
enabled = []
TOML
)

docker compose --env-file "$bytecraft_fixture/compose.env" -p "$bytecraft_project" \
  -f compose.baseline.yaml config --quiet
docker compose --env-file "$bytecraft_fixture/compose.env" -p "$bytecraft_project" \
  -f compose.baseline.yaml up -d --wait
docker compose --env-file "$bytecraft_fixture/compose.env" -p "$bytecraft_project" \
  -f compose.baseline.yaml exec -T chirpstack /usr/bin/chirpstack --version
docker compose --env-file "$bytecraft_fixture/compose.env" -p "$bytecraft_project" \
  -f compose.baseline.yaml port chirpstack 8080
```

The output of `port` gives the loopback UI and gRPC address. Release-matched clients generated as described in [CHIRPSTACK_API](../../docs/CHIRPSTACK_API.md) can call anonymous `Settings({})` and check that `Profile({})` returns `UNAUTHENTICATED`. Run read-only probes against this fixture using a bounded deadline. Keep any disposable token in process memory.

When finished, stop only this fixture, including its volumes, and delete the generated secret files:

```sh
docker compose --env-file "$bytecraft_fixture/compose.env" -p "$bytecraft_project" \
  -f compose.baseline.yaml down --volumes
rm -- "$bytecraft_fixture/config/chirpstack.toml" \
  "$bytecraft_fixture/config/region_eu868.toml" "$bytecraft_fixture/compose.env"
rmdir -- "$bytecraft_fixture/config" "$bytecraft_fixture"
```
