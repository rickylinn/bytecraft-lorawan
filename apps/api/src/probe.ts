import {
  ChirpStackError,
  createChirpStackClient,
} from "@bytecraft/chirpstack-client";
import { loadConfig } from "./config.ts";

async function readProbeInput() {
  let rawInput = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    rawInput += String(chunk);
    if (rawInput.length > 4096) throw new Error();
  }
  const input: unknown = JSON.parse(rawInput);
  if (
    !input ||
    typeof input !== "object" ||
    !("email" in input) ||
    typeof input.email !== "string" ||
    !input.email ||
    !("password" in input) ||
    typeof input.password !== "string" ||
    !input.password ||
    !("tenantId" in input) ||
    typeof input.tenantId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.tenantId)
  ) {
    throw new Error();
  }
  return {
    email: input.email,
    password: input.password,
    tenantId: input.tenantId,
  };
}

try {
  const { email, password, tenantId } = await readProbeInput();
  const client = createChirpStackClient(loadConfig().upstream);
  try {
    const user = await client.login({ email, password });
    const { user: profile } = await user.profile();
    const version = profile?.isAdmin
      ? (await user.getVersion()).version
      : undefined;
    const gateways = await user.listGateways({
      tenantId,
      limit: 25,
      offset: 0,
      search: "",
      multicastGroupId: "",
      orderBy: 0,
      orderByDesc: false,
    });
    console.log(
      JSON.stringify({
        authenticated: true,
        version,
        gatewayCount: gateways.totalCount,
      }),
    );
  } finally {
    client.close();
  }
} catch (error) {
  console.error(error instanceof ChirpStackError ? error.code : "PROBE_FAILED");
  process.exitCode = 1;
}
