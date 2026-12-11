// M10 performance baseline (T15, ADR 073). Run by test-stack.sh against the
// disposable bundled stack only: it creates a synthetic fleet of disabled
// devices in a new application, measures read latency through the web
// entrance at fixed concurrency, then deletes the application. Writes are
// never retried. Prints one JSON report and exits non-zero over budget.
import { readFileSync } from "node:fs";

const origin = process.env.BYTECRAFT_STACK_WEB;
const directory = process.env.BYTECRAFT_M1_LAB_DIR;
if (!origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !directory) {
  throw new Error("Run through infra/scripts/test-stack.sh.");
}
const FLEET = Number(process.env.BYTECRAFT_PERF_FLEET ?? 1000);
const REQUESTS = 200;
const CONCURRENCY = 10;
const P95_BUDGET_MS = 1000;

const fixture = JSON.parse(readFileSync(`${directory}/e2e.json`, "utf8"));
const password = readFileSync(`${directory}/operator`, "utf8").trim();
const tenant = fixture.tenantA.id;
let cookie = "";
let csrf = "";

async function call(method, path, body) {
  const headers = { origin, cookie };
  if (method !== "GET") headers["x-csrf-token"] = csrf;
  if (body) headers["content-type"] = "application/json";
  const response = await fetch(origin + path, {
    method,
    headers,
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, text, response };
}

const login = await fetch(`${origin}/api/v1/auth/login`, {
  method: "POST",
  headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ email: "admin", password }),
});
if (!login.ok) throw new Error(`Login failed with ${login.status}`);
cookie = login.headers
  .getSetCookie()
  .map((c) => c.split(";")[0])
  .join("; ");
csrf = JSON.parse((await call("GET", "/api/v1/auth/me")).text).session
  .csrfToken;

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  const round = (n) => Math.round(n * 10) / 10;
  return {
    n: sorted.length,
    p50: round(at(0.5)),
    p95: round(at(0.95)),
    p99: round(at(0.99)),
    max: round(sorted.at(-1)),
  };
}

async function pool(count, concurrency, task) {
  const samples = [];
  let next = 0;
  let failures = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < count) {
        const index = next++;
        const started = performance.now();
        const ok = await task(index);
        samples.push(performance.now() - started);
        if (!ok) failures++;
      }
    }),
  );
  return { ...stats(samples), failures };
}

const base = `/api/v1/tenants/${tenant}/applications`;
const created = await call("POST", base, {
  name: `perf-${fixture.tag}`,
  description: "M10 synthetic fleet",
  tags: {},
});
if (created.status !== 201)
  throw new Error(`Application create failed: ${created.status}`);
const application = JSON.parse(created.text).id;
const devices = `${base}/${application}/devices`;
const report = {
  fleet: FLEET,
  requests: REQUESTS,
  concurrency: CONCURRENCY,
  budgetP95Ms: P95_BUDGET_MS,
  results: {},
};
let failed = false;
try {
  const eui = (index) => `f1ee70${index.toString(16).padStart(10, "0")}`;
  report.results["create device (concurrency 8)"] = await pool(
    FLEET,
    8,
    async (index) => {
      const result = await call("POST", devices, {
        name: `perf ${index.toString().padStart(5, "0")}`,
        devEui: eui(index),
        deviceProfileId: fixture.profile.id,
        isDisabled: true,
        skipFcntCheck: false,
        joinEui: "",
        description: "",
        tags: { fleet: index % 2 ? "odd" : "even" },
        variables: {},
      });
      return result.status === 201;
    },
  );
  const total = JSON.parse(
    (await call("GET", `${devices}?limit=1`)).text,
  ).totalCount;
  report.listedTotal = total;
  if (total !== FLEET) failed = true;

  const reads = {
    "device list, first page of 50": () => `${devices}?limit=50`,
    "device list, last page of 50": () =>
      `${devices}?limit=50&offset=${FLEET - 50}`,
    "device list, name search": (i) =>
      `${devices}?limit=50&search=perf%20${String(i % 100).padStart(3, "0")}`,
    "device list, tag filter": () =>
      `${devices}?limit=50&tagKey=fleet&tagValue=odd`,
    "device detail": (i) => `${devices}/${eui(i % FLEET)}`,
    "application list": () => `${base}?limit=25`,
    "gateway list": () => `/api/v1/tenants/${tenant}/gateways?limit=25`,
    "tenant dashboard summary": () =>
      `/api/v1/tenants/${tenant}/dashboard/summary`,
    "global search": (i) =>
      `/api/v1/search?q=perf%20${String(i % 1000).padStart(5, "0")}`,
  };
  for (const [name, path] of Object.entries(reads)) {
    const result = await pool(
      REQUESTS,
      CONCURRENCY,
      async (i) => (await call("GET", path(i))).status === 200,
    );
    report.results[name] = result;
    if (result.failures || result.p95 > P95_BUDGET_MS) failed = true;
  }
  if (report.results["create device (concurrency 8)"].failures) failed = true;
} finally {
  const removed = await call("DELETE", `${base}/${application}`);
  report.cleanup = removed.status;
  if (removed.status !== 204) failed = true;
  await call("POST", "/api/v1/auth/logout");
}
console.log(JSON.stringify(report, null, 1));
if (failed) {
  console.error(
    "Performance baseline failed: an error, a missing device or a p95 over budget.",
  );
  process.exit(1);
}
