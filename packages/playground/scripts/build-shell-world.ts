import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  digestOf,
  readElementManifest,
  openWorldSource,
  worldToJson,
} from "@canvas-ir/world-document";
import { shellWorldDefinition, shellWorldV5Definition } from "../src/world/shell-authoring";
import { worldIcons } from "../src/world/shell-icons";
import { installProvider } from "../src/world/shell-formats";
import { openShellWorld } from "../src/world/shell-open";
import { NEW_WORLD } from "../src/world/room-starter";
import { ReleaseData } from "./release-data";
import { BOARD_PAGE, EXPERIMENTS, experimentPage, shellPage } from "./shell-page";

function hash(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readArguments([shell, version, address, output, harmony]: readonly string[]) {
  if (!shell || !version || !address || !output || !/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error("Pass SHELL_CHECKOUT VERSION SHELL_ORIGIN OUTPUT_DIRECTORY [HARMONY_CHECKOUT]");
  }
  const origin = new URL(address);
  if (origin.origin !== address || !["http:", "https:"].includes(origin.protocol)) {
    throw new Error("Pass the exact Shell origin");
  }
  return {
    harmony,
    shell: resolve(shell),
    version,
    origin: origin.origin,
    output: resolve(output),
  };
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

/** Only the explicitly selected checkout is trusted. No module fetches at runtime. */
async function appEntry(scratch: string, world: (name: string) => string) {
  const app = world("shell-app.ts");
  if (!input.harmony) {
    return app;
  }
  const folder = resolve(input.harmony, "dist/harmony-stage-package");
  const manifest = await Bun.file(join(folder, "element.json")).bytes();
  const read = readElementManifest(JSON.parse(new TextDecoder().decode(manifest)));
  const origin = { uri: "urn:sha256:" + hash(manifest), digest: await digestOf(manifest) };
  const bytes = await Bun.file(join(folder, "element.js")).bytes();
  if (!read.ok || read.manifest.entry !== "element.js" || read.manifest.sha256 !== hash(bytes)) {
    throw new Error("Invalid Harmony stage package or digest");
  }
  const stage = join(scratch, "stage.js");
  await Bun.write(stage, bytes);
  const entry = join(scratch, "app.ts");

  await Bun.write(
    entry,
    `
    import {createWorldProvider} from ${JSON.stringify(stage)};

    import {${installProvider.name} as installProvider} from ${JSON.stringify(world("shell-formats.ts"))};
    installProvider(createWorldProvider(),${JSON.stringify(origin)});
    await import(${JSON.stringify(app)});
  `,
  );
  return entry;
}

/** One script of the editor, bundled with everything it imports. */
async function bundle(entrypoint: string): Promise<Uint8Array> {
  const result = await Bun.build({
    entrypoints: [entrypoint],
    target: "browser",
    minify: true,
    plugins: [
      data.plugin(),
      {
        name: "separate-space",
        setup(build) {
          // Keep the encoder out of initial editor loading.
          build.onResolve({ filter: /^\.\/movie-encoder$/u }, () => ({
            path: "./movie.js",
            external: true,
          }));
          // The three.js room loads on demand so app.js fits Shell's per-file limit.
          build.onResolve({ filter: /^\.\/shell-space$/u }, () => ({
            path: "./space.js",
            external: true,
          }));
        },
      },
    ],
  });
  const output = result.outputs[0];
  if (!result.success || !output || result.outputs.length !== 1) {
    throw new AggregateError(result.logs, "World editor build failed");
  }
  if (output.size > 4 * 1024 * 1024) {
    throw new Error("Shell script exceeds 4 MiB: " + output.path);
  }
  return new Uint8Array(await output.arrayBuffer());
}

async function validateIcons(sdk: string) {
  const sdkModule = (await import(sdk)) as { isIconPath(path: string): boolean };
  for (const [name, path] of Object.entries(worldIcons)) {
    if (!sdkModule.isIconPath(path)) {
      throw new Error("Invalid Shell icon: " + name);
    }
  }
}

/**
 * The editor's scripts. `editor.js` connects to Shell and then loads
 * `app.js`, which runs the board or the 3D room and, when opened, the
 * board's experiments.
 */
async function editorScripts(shell: string): Promise<Map<string, Uint8Array>> {
  const scratch = await mkdtemp(join(tmpdir(), "canvas-ir-shell-editor-"));
  const world = (name: string) => resolve(import.meta.dir, `../src/world/${name}`);
  try {
    const entrypoint = join(scratch, "editor.ts");
    const sdk = join(shell, "packages/core/src/editor-sdk.ts");
    await validateIcons(sdk);
    await Bun.write(
      entrypoint,
      `import {${editorExport}} from ${JSON.stringify(world("shell-open.ts"))}; import {connectEditor, mountDocument, connectDocumentOpening, discoverHost, connectContents, connectDocumentSearch, connectEntryName, chooseMaterialFile, streamMaterialFile, onMaterialFileDrop, saveFile} from ${JSON.stringify(sdk)}; await ${editorExport}(connectEditor, mountDocument, {connectDocumentOpening, discoverHost, connectContents, connectDocumentSearch, connectEntryName, chooseMaterialFile, streamMaterialFile, onMaterialFileDrop, saveFile});`,
    );
    const scripts = new Map([
      ["editor.js", await bundle(entrypoint)],
      ["app.js", await bundle(await appEntry(scratch, world))],
      ["space.js", await bundle(world("shell-space.ts"))],
      ["movie.js", await bundle(world("movie-encoder.ts"))],
    ]);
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
// replace an earlier one.
const seed = openWorldSource(NEW_WORLD);

if (!seed.ok) {
  throw new Error("Invalid new World seed");
}

const root = worldToJson(seed.value).root;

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
  iconPath: worldIcons.globe,
  schema,
  schemaSha256: hash(schema),
  manifest,
  entry: "index.html",
  initial: JSON.stringify({
    ...root,
    props: { ...root.props, version: shellWorldDefinition.version },
  }),
  // Optional resource metadata only. Owners choose when to upgrade.
  schemaUpgrade: {
    kind: "additive",
    fromVersion: shellWorldV5Definition.version,
    fromSha256: hash(JSON.stringify(shellWorldV5Definition)),
  },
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
        ...(input.harmony ? { harmonyCommit: gitCommit(input.harmony) } : {}),
        version: input.version,
        origin: input.origin,
        sha256: hash(descriptor),
      },
      null,
      2,
    ) + "\n",
  ),
]);
