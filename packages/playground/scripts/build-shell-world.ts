import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openWorldSource, worldToJson } from "@canvas-ir/world-document";
import { shellWorldDefinition } from "../src/world/shell-authoring";
import { openShellWorld } from "../src/world/shell-open";
import { ReleaseData } from "./release-data";
import { BOARD_PAGE, EXPERIMENTS, experimentPage, shellPage } from "./shell-page";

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

/** One script of the editor, bundled with everything it imports. */
async function bundle(entrypoint: string): Promise<Uint8Array> {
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
}

/**
 * The editor's scripts. `editor.js` connects to Shell and then loads only
 * what the World needs: `board.js`, the Playground, or `room.js`, the 3D room.
 */
async function editorScripts(shell: string): Promise<Map<string, Uint8Array>> {
  const scratch = await mkdtemp(join(tmpdir(), "canvas-ir-shell-editor-"));
  const world = (name: string) => resolve(import.meta.dir, `../src/world/${name}`);
  try {
    const entrypoint = join(scratch, "editor.ts");
    const sdk = join(shell, "packages/core/src/editor-sdk.ts");
    await Bun.write(
      entrypoint,
      `import {${editorExport}} from ${JSON.stringify(world("shell-open.ts"))}; import {connectEditor} from ${JSON.stringify(sdk)}; await ${editorExport}(connectEditor);`,
    );
    const scripts = new Map([
      ["editor.js", await bundle(entrypoint)],
      ["board.js", await bundle(world("shell-board-open.ts"))],
      ["room.js", await bundle(world("shell-room.ts"))],
    ]);
    for (const { name, entry } of EXPERIMENTS) {
      scripts.set(`${name}.js`, await bundle(resolve(import.meta.dir, `../src/${entry}`)));
    }
    return scripts;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function asset(path: string, mediaType: string, value: string | Uint8Array) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return { path, mediaType, bytes, size: bytes.length, sha256: hash(bytes) };
}

const scripts = await editorScripts(input.shell);

const release = { origin: input.origin, version: input.version };

const board = await shellPage(BOARD_PAGE, { ...release, script: "editor.js" });

const experiments = await Promise.all(
  EXPERIMENTS.map(async (source) => ({ name: source.name, ...(await experimentPage(source)) })),
);

const assets = [
  asset("index.html", "text/html", board.html),
  asset("index.css", "text/css", board.css),
  ...experiments.flatMap(({ name, css, module }) => [
    asset(`${name}.css`, "text/css", css),
    asset(`${name}-page.js`, "text/javascript", module),
  ]),
  ...[...scripts].map(([path, bytes]) => asset(path, "text/javascript", bytes)),
  ...(await data.assets()).map(({ path, text }) => asset(path, "text/javascript", text)),
  // The lighting page's floor, an image its room loads beside the page.
  asset(
    "lighting-floor.png",
    "image/png",
    new Uint8Array(
      await Bun.file(resolve(import.meta.dir, "../src/lighting/lighting-floor.png")).arrayBuffer(),
    ),
  ),
];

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
