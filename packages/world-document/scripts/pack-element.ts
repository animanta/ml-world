// Packs an element for publishing: one bundled ES module (`element.js`) whose
// default export is the element package, and its manifest (`element.json`)
// with the module's digest. Usage:
//   bun packages/world-document/scripts/pack-element.ts <entry.ts> <export name> <out dir>
// The out directory is what a host loads with `loadElementPackage(<out>/element.json)`.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { manifestOf, sha256Of } from "../src/element-packages";
import type { ElementManifest } from "../src/element-packages";
import type { ElementPackage } from "../src/mounts";

const ENTRY = "element.js";

async function bundle(entry: string, name: string, provider: boolean): Promise<Uint8Array> {
  const scratch = await mkdtemp(join(tmpdir(), "element-pack-"));
  try {
    const wrapper = join(scratch, "element.ts");
    const exports = provider ? ", createWorldProvider" : "";
    await writeFile(
      wrapper,
      `export { ${name} as default${exports} } from ${JSON.stringify(entry)};\n`,
    );
    const built = await Bun.build({
      entrypoints: [wrapper],
      target: "browser",
      format: "esm",
      minify: true,
    });
    const output = built.outputs[0];
    if (!built.success || !output || built.outputs.length !== 1) {
      throw new AggregateError(built.logs, "The element did not bundle into one module");
    }
    return new Uint8Array(await output.arrayBuffer());
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Packs the element `name` exported by `entry` into `out`, and returns its manifest. */
export async function packElement(
  entry: string,
  name: string,
  out: string,
): Promise<ElementManifest> {
  const source = resolve(entry);
  const module = (await import(source)) as Record<string, unknown>;
  const element = module[name] as ElementPackage | undefined;
  if (!element?.declaration || typeof element.mount !== "function") {
    throw new Error(`${entry} exports no element package named ${name}`);
  }
  const bytes = await bundle(source, name, typeof module.createWorldProvider === "function");
  const manifest = manifestOf(element, ENTRY, await sha256Of(bytes));
  await mkdir(out, { recursive: true });
  await writeFile(join(out, ENTRY), bytes);
  await writeFile(join(out, "element.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (import.meta.main) {
  const [entry, name, out] = process.argv.slice(2);
  if (!entry || !name || !out) {
    throw new Error("Usage: pack-element.ts <entry.ts> <export name> <out dir>");
  }
  const manifest = await packElement(entry, name, out);
  console.log(`Packed ${manifest.name} ${manifest.declaration} into ${out}`);
}
