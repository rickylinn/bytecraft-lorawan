// Regenerates docs/openapi.json from the route contract.
import { writeFileSync } from "node:fs";
import { renderOpenApi } from "./openapi.ts";

writeFileSync(
  new URL("../../../docs/openapi.json", import.meta.url),
  renderOpenApi(),
);
