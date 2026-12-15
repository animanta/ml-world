import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openWorldSource, worldToJson } from "@canvas-ir/world-document";
import { shellWorldDefinition } from "../src/world/shell-authoring";
import { openShellWorld } from "../src/world/shell-open";
import { ReleaseData } from "./release-data";
import { shellPage } from "./shell-page";

function hash(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readArguments([shell, version, address, output]: readonly string[]) {
  if (!shell || !version || !address || !output || !/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error("Pass SHELL_CHECKOUT VERSION SHELL_ORIGIN OUTPUT_DIRECTORY");
  }
  const origin = new URL(address);
  if (origin.origin !== address || !["http:", "https:"].includes(origin.protocol)) {
    throw new Error("Pass the exact Shell origin");
  }
  return { shell: resolve(shell), version, origin: origin.origin, output: resolve(output) };
}

const input = readArguments(process.argv.slice(2));

const editorExport = openShellWorld.name;

function gitCommit(cwd: string) {
  const result = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd });
  if (result.exitCode !== 0) {
    throw new Error("Cannot identify a source commit");
  }
  return result.stdout.toString().trim();
}

/**
 * The editor's frame may not fetch, so the data files the Playground fetches
 * (the world map, the books, Havok's WebAssembly) ship as release data
 * (src/world/release-data.ts). Running Havok still needs the frame to allow
 * WebAssembly.
 */
const data = new ReleaseData();

async function scriptBytes(shell: string) {
  const scratch = await mkdtemp(join(tmpdir(), "canvas-ir-shell-editor-"));
  try {
    const entrypoint = join(scratch, "editor.ts");
    const editor = resolve(import.meta.dir, "../src/world/shell-open.ts");
    const sdk = join(shell, "packages/core/src/editor-sdk.ts");
    await Bun.write(
      entrypoint,
      `import {${editorExport}} from ${JSON.stringify(editor)}; import {connectEditor} from ${JSON.stringify(sdk)}; await ${editorExport}(connectEditor);`,
    );
    const result = await Bun.build({
      entrypoints: [entrypoint],
      target: "browser",
      minify: true,
      plugins: [data.plugin()],
    });
    const output = result.outputs[0];
    if (!result.success || !output || result.outputs.length !== 1) {
      throw new AggregateError(result.logs, "World editor build failed");
    }
    return new Uint8Array(await output.arrayBuffer());
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function asset(path: string, mediaType: string, value: string | Uint8Array) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return { path, mediaType, bytes, size: bytes.length, sha256: hash(bytes) };
}

const editorScript = await scriptBytes(input.shell);

const { html, css } = await shellPage({
  origin: input.origin,
  version: input.version,
  script: "editor.js",
  stylesheet: "editor.css",
});

const assets = [
  asset("index.html", "text/html", html),
  asset("editor.css", "text/css", css),
  asset("editor.js", "text/javascript", editorScript),
  ...(await data.assets()).map(({ path, text }) => asset(path, "text/javascript", text)),
];

// Shell takes at most 16 MiB of assets in a release.
const ASSET_BYTES = 16 * 1024 * 1024;

const assetBytes = assets.reduce((total, { size }) => total + size, 0);

if (assetBytes > ASSET_BYTES) {
  throw new Error(
    `The release has ${String(assetBytes)} bytes of assets; Shell takes ${String(ASSET_BYTES)}`,
  );
}

const manifest = JSON.stringify({
  version: 2,
  assets: assets.map(({ path, sha256, mediaType, size }) => ({ path, sha256, mediaType, size })),
});

const sourceCommit = gitCommit(import.meta.dir);

const schema = JSON.stringify(shellWorldDefinition);

// What Shell creates for a new World. A release that changes it cannot
// replace an earlier one, so the editor furnishes it instead on first open.
const seed = openWorldSource(
  '<world id="new-world" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>',
);

if (!seed.ok) {
  throw new Error("Invalid new World seed");
}

const identity = {
  placement: "isolated",
  packageId: "canvas-ir-world",
  packageVersion: input.version,
  schemaId: shellWorldDefinition.id,
  schemaVersion: shellWorldDefinition.version,
  sha256: hash(manifest),
};

const descriptor = JSON.stringify({
  protocol: 2,
  sourceCommit,
  identity,
  formatId: identity.schemaId,
  label: "Canvas IR World",
  schema,
  schemaSha256: hash(schema),
  manifest,
  entry: "index.html",
  initial: JSON.stringify(worldToJson(seed.value).root),
});

await Promise.all([
  ...assets.map(({ path, bytes }) => Bun.write(join(input.output, path), bytes)),
  Bun.write(join(input.output, "release.json"), descriptor),
  Bun.write(
    join(input.output, "evidence.json"),
    JSON.stringify(
      {
        sourceCommit,
        shellCommit: gitCommit(input.shell),
        version: input.version,
        origin: input.origin,
        sha256: hash(descriptor),
      },
      null,
      2,
    ) + "\n",
  ),
]);
