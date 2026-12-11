#!/bin/sh
set -eu
umask 077

BYTECRAFT_M1_LAB_DIR=$(mktemp -d)
# Playwright's failure accessibility snapshot can include password input values.
export PLAYWRIGHT_NO_COPY_PROMPT=1
suffix=$(openssl rand -hex 6)
export BYTECRAFT_M1_LAB_DIR
export BYTECRAFT_M1_LAB_NETWORK="bytecraft-m1-lab-$suffix"
export BYTECRAFT_GATEWAY_UDP_BIND=127.0.0.1:
export BYTECRAFT_SECRETS_DIR="$BYTECRAFT_M1_LAB_DIR/secrets"
export BYTECRAFT_STANDALONE_CA_DIR="$BYTECRAFT_M1_LAB_DIR/trust"
export LORAWAN_REGION=eu868
export CHIRPSTACK_GRPC_HOST=tls-fixture:8443
export CHIRPSTACK_GRPC_CA_FILE=/run/bytecraft/ca/test-ca.pem
# The lab ChirpStack gets a disposable gateway CA (ADR 046).
export BYTECRAFT_GATEWAY_CERTIFICATES=true
export BYTECRAFT_MQTT_CERTIFICATES=true

# Fixed loopback ports so each deployment knows its browser origin up front.
free_port() {
    node -e 'const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); })'
}
bundled_port=$(free_port)
standalone_port=$(free_port)

bundled() {
    BYTECRAFT_WEB_BIND="127.0.0.1:$bundled_port" BYTECRAFT_PUBLIC_ORIGIN="http://127.0.0.1:$bundled_port" \
        docker compose -p "bytecraft-m1-bundled-$suffix" -f compose.yaml -f infra/m1-test/bundled.yaml --profile gateway-udp "$@"
}

standalone() {
    BYTECRAFT_WEB_BIND="127.0.0.1:$standalone_port" BYTECRAFT_PUBLIC_ORIGIN="http://127.0.0.1:$standalone_port" \
        docker compose -p "bytecraft-m1-standalone-$suffix" -f compose.standalone.yaml -f infra/m1-test/standalone.yaml "$@"
}

cleanup() {
    result=$?
    if [ "$result" -ne 0 ]; then
        bundled ps --all >&2 || true
        standalone ps --all >&2 || true
    fi
    standalone down --volumes >/dev/null 2>&1 || true
    bundled down --volumes >/dev/null 2>&1 || true
    rm -rf -- "$BYTECRAFT_M1_LAB_DIR"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

sh infra/scripts/init-bundled.sh
mkdir "$BYTECRAFT_M1_LAB_DIR/tls" "$BYTECRAFT_STANDALONE_CA_DIR"
chmod 755 "$BYTECRAFT_STANDALONE_CA_DIR"
openssl rand -hex 32 > "$BYTECRAFT_M1_LAB_DIR/operator"
openssl req -new -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=Bytecraft M1 fixture CA'     -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign'     -keyout "$BYTECRAFT_M1_LAB_DIR/ca.key" -out "$BYTECRAFT_M1_LAB_DIR/test-ca.pem" 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=tls-fixture'     -keyout "$BYTECRAFT_M1_LAB_DIR/tls/server.key" -out "$BYTECRAFT_M1_LAB_DIR/server.csr" 2>/dev/null
printf 'subjectAltName=DNS:localhost,DNS:tls-fixture\nextendedKeyUsage=serverAuth\n' > "$BYTECRAFT_M1_LAB_DIR/extensions"
openssl x509 -req -in "$BYTECRAFT_M1_LAB_DIR/server.csr"     -CA "$BYTECRAFT_M1_LAB_DIR/test-ca.pem" -CAkey "$BYTECRAFT_M1_LAB_DIR/ca.key"     -CAcreateserial -days 1 -extfile "$BYTECRAFT_M1_LAB_DIR/extensions"     -out "$BYTECRAFT_M1_LAB_DIR/tls/server.pem" 2>/dev/null
mkdir "$BYTECRAFT_M1_LAB_DIR/gateway-ca"
openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 \
    -subj '/CN=Bytecraft lab gateway CA' -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign' \
    -keyout "$BYTECRAFT_M1_LAB_DIR/gateway-ca/ca.key" -out "$BYTECRAFT_M1_LAB_DIR/gateway-ca/ca.pem" 2>/dev/null
chmod 755 "$BYTECRAFT_M1_LAB_DIR/gateway-ca"
chmod 644 "$BYTECRAFT_M1_LAB_DIR/gateway-ca/ca.pem"
cp "$BYTECRAFT_M1_LAB_DIR/test-ca.pem" "$BYTECRAFT_STANDALONE_CA_DIR/test-ca.pem"
chmod 444 "$BYTECRAFT_STANDALONE_CA_DIR/test-ca.pem"

bundled config --quiet
standalone config --quiet
printf 'Host architecture: %s; Docker server: %s\n' "$(uname -m)" "$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}')"
bundled up -d --build --wait --wait-timeout 120
printf 'ChirpStack image platform: %s\n' "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$(docker inspect --format '{{.Image}}' "$(bundled ps -q chirpstack)")")"
bundled exec -T chirpstack /bin/sh -c '
    umask 077
    password_file=$(mktemp /run/chirpstack/operator.XXXXXX)
    trap "rm -f \$password_file" EXIT
    cat > "$password_file"
    /usr/bin/chirpstack -c /run/chirpstack set-password --email admin --password-file "$password_file"
' < "$BYTECRAFT_M1_LAB_DIR/operator" >/dev/null
# Fictional vendor/device/global-profile catalog, loaded with ChirpStack's
# own import command (ADR 051): the API has no way to create catalog entries.
bundled exec -T chirpstack rm -rf /tmp/bytecraft-catalog
bundled cp infra/chirpstack/fixture-catalog chirpstack:/tmp/bytecraft-catalog
bundled exec -T chirpstack /bin/sh -c '
    set -e
    /usr/bin/chirpstack -c /run/chirpstack import-device-profiles -d /tmp/bytecraft-catalog >/dev/null 2>&1
    rm -rf /tmp/bytecraft-catalog
'
standalone up -d --no-build --wait --wait-timeout 90

export BYTECRAFT_M1_LAB_GRPC
BYTECRAFT_M1_LAB_GRPC=$(bundled port chirpstack 8080)
export BYTECRAFT_M1_LAB_TLS
BYTECRAFT_M1_LAB_TLS=$(bundled port tls-fixture 8443 | sed 's/^127\.0\.0\.1:/localhost:/')
# Loopback-only UDP port of the lab gateway bridge: the M8 suite sends one
# synthetic Semtech PUSH_DATA so ChirpStack produces real frames and events.
export BYTECRAFT_M1_LAB_UDP
BYTECRAFT_M1_LAB_UDP=$(bundled port gateway-bridge 1700 --protocol udp)
pnpm test:integration

bundled_web=$(bundled port web 8080)
standalone_web=$(standalone port web 8080)

# Real-upstream browser suite: everything against bundled, shared cases against standalone.
# Every identity signs in from the one lab address, so each bundled spec file
# gets a fresh API process: the login throttle (20 per 5 min per address,
# ADR 032) is in memory and is kept unchanged rather than relaxed for tests.
fresh_bundled_api() {
    bundled restart api >/dev/null
    curl -fsS --retry 20 --retry-delay 1 --retry-all-errors "http://$bundled_web/health/ready" >/dev/null
}
for spec in tests/e2e-stack/*.spec.ts; do
    BYTECRAFT_STACK_WEB="http://$bundled_web" pnpm exec playwright test -c playwright.stack.config.ts "$spec"
    fresh_bundled_api
done
# T15 baseline (ADR 073): a synthetic fleet measured through the bundled web
# entrance, with the API's memory before and after.
api_memory() { docker stats --no-stream --format '{{.MemUsage}}' "$(bundled ps -q api)"; }
printf 'API memory before the performance baseline: %s\n' "$(api_memory)"
BYTECRAFT_STACK_WEB="http://$bundled_web" node infra/scripts/performance.mjs
printf 'API memory after the performance baseline: %s\n' "$(api_memory)"
fresh_bundled_api
for spec in tests/e2e-stack/*.spec.ts; do
    grep -q '@both' "$spec" || continue
    BYTECRAFT_STACK_WEB="http://$standalone_web" pnpm exec playwright test -c playwright.stack.config.ts "$spec" --grep @both
    standalone restart api >/dev/null
    curl -fsS --retry 20 --retry-delay 1 --retry-all-errors "http://$standalone_web/health/ready" >/dev/null
done

# Sessions live only in API memory: a restart must invalidate an existing cookie.
login_body() {
    node -e '
        const fs = require("node:fs");
        const { users } = JSON.parse(fs.readFileSync(process.env.BYTECRAFT_M1_LAB_DIR + "/e2e.json", "utf8"));
        process.stdout.write(JSON.stringify(users.regular));
    '
}
jar="$BYTECRAFT_M1_LAB_DIR/cookies"
login_body | curl -fsS -o /dev/null -c "$jar" -H "Origin: http://$bundled_web" \
    -H 'Content-Type: application/json' --data-binary @- "http://$bundled_web/api/v1/auth/login"
test "$(curl -sS -o /dev/null -w '%{http_code}' -b "$jar" "http://$bundled_web/api/v1/auth/me")" = 200
bundled restart api
curl -fsS --retry 20 --retry-delay 1 --retry-all-errors "http://$bundled_web/health/ready" >/dev/null
test "$(curl -sS -o /dev/null -w '%{http_code}' -b "$jar" "http://$bundled_web/api/v1/auth/me")" = 401
for web in "$bundled_web" "$standalone_web"; do
    test "$(curl -fsS "http://$web/health/live")" = '{"status":"alive"}'
    test "$(curl -fsS "http://$web/health/ready")" = '{"status":"ready"}'
    test "$(curl -fsS "http://$web/api")" = '{"service":"bytecraft-api"}'
done

probe_input() {
    node -e '
        const fs = require("node:fs");
        const directory = process.env.BYTECRAFT_M1_LAB_DIR;
        process.stdout.write(JSON.stringify({
          email: "admin",
          password: fs.readFileSync(directory + "/operator", "utf8").trim(),
          tenantId: fs.readFileSync(directory + "/tenant-id", "utf8").trim(),
        }));
    '
}
probe() {
    probe_input | "$1" exec -T api node dist/probe.js
}

expected='{"authenticated":true,"version":"4.20.2","gatewayCount":1}'
test "$(probe bundled)" = "$expected"
test "$(probe standalone)" = "$expected"
for service in api web; do
    bundled_id=$(docker inspect "$(bundled ps -q "$service")" --format '{{.Image}}')
    standalone_id=$(docker inspect "$(standalone ps -q "$service")" --format '{{.Image}}')
    test "$bundled_id" = "$standalone_id"
done
test "$(standalone config --services | sort | tr '\n' ' ')" = 'api web '
test -n "$(bundled port gateway-bridge 1700 --protocol udp)"

bundled stop chirpstack
for web in "$bundled_web" "$standalone_web"; do
    test "$(curl -sS -o /dev/null -w '%{http_code}' "http://$web/health/ready")" = 503
    test "$(curl -fsS "http://$web/health/live")" = '{"status":"alive"}'
done
bundled start chirpstack
for web in "$bundled_web" "$standalone_web"; do
    curl -fsS --retry 10 --retry-delay 1 --retry-all-errors "http://$web/health/ready" >/dev/null
done
test "$(probe standalone)" = "$expected"

# No credential material may reach the Bytecraft service logs.
node -e '
    const fs = require("node:fs");
    const directory = process.env.BYTECRAFT_M1_LAB_DIR;
    const { users } = JSON.parse(fs.readFileSync(directory + "/e2e.json", "utf8"));
    const secrets = [fs.readFileSync(directory + "/operator", "utf8").trim()];
    for (const user of Object.values(users)) secrets.push(user.password, user.password + "-rotated");
    for (const file of ["issued-keys", "integration-secrets", "device-secrets"]) {
      const path = directory + "/" + file;
      if (fs.existsSync(path)) secrets.push(...fs.readFileSync(path, "utf8").split("\n").filter(Boolean));
    }
    fs.writeFileSync(directory + "/known-secrets", secrets.join("\n") + "\n", { mode: 0o600 });
'
for mode in bundled standalone; do
    "$mode" logs --no-color api web > "$BYTECRAFT_M1_LAB_DIR/$mode.log" 2>&1
    if grep -qF -f "$BYTECRAFT_M1_LAB_DIR/known-secrets" "$BYTECRAFT_M1_LAB_DIR/$mode.log" ||
        grep -qE 'eyJ[A-Za-z0-9_-]{10,}\.|[Bb]earer ' "$BYTECRAFT_M1_LAB_DIR/$mode.log"; then
        printf '%s\n' "Credential material found in $mode service logs." >&2
        exit 1
    fi
done
printf '%s\n' 'Integration, browser suites in both modes, restart invalidation, identical images, Gateway Bridge listener, readiness recovery and log secret scan all passed.'
