import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = fileURLToPath(new URL("../../../", import.meta.url));
const proto = fileURLToPath(new URL("../proto/", import.meta.url));
const output = fileURLToPath(new URL("../src/generated/", import.meta.url));
const manifest = readFileSync(
  join(workspace, "docs/CHIRPSTACK_PROTO.sha256"),
  "utf8",
);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const inputs = [];

for (const entry of manifest.trimEnd().split("\n")) {
  const [expected, file] = entry.split("  ");
  if (sha256(readFileSync(join(proto, file))) !== expected) {
    throw new Error(`Upstream proto checksum mismatch for ${file}.`);
  }
  if (file.startsWith("api/")) inputs.push(file);
}

const version = execFileSync("protoc", ["--version"], {
  encoding: "utf8",
}).trim();
if (version !== "libprotoc 36.2") throw new Error("Expected protoc 36.2.");

mkdirSync(output, { recursive: true });
execFileSync(
  "protoc",
  [
    "-I",
    ".",
    `--ts_proto_out=${output}`,
    "--ts_proto_opt=outputServices=grpc-js,forceLong=string,esModuleInterop=true,importSuffix=.js",
    ...inputs,
  ],
  { cwd: proto, stdio: "inherit" },
);

const files = readdirSync(output, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(output, join(entry.parentPath, entry.name)))
  .sort();
const hashes = files.map(
  (file) => `${sha256(readFileSync(join(output, file)))}  ${file}\n`,
);
if (
  sha256(hashes.join("")) !==
  "e820ccd48cfcc3641b72814d7701cd6f4a063bffed3fcce22e093a4060967e25"
) {
  throw new Error(
    "Generated output does not match the approved ChirpStack v4.20.2 baseline.",
  );
}
