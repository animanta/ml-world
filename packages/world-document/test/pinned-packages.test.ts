import { createWorldProvider, dial } from "./sample-provider";
import { checkProvider } from "../src/index";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { packElement } from "../scripts/pack-element";
import { expect, test } from "bun:test";
import {
  digestOf,
  ElementRegistry,
  manifestOf,
  mountsOf,
  openWorldSource,
  projectWorld,
  resolvePinnedPackages,
  sha256Of,
  worldToSource,
} from "../src/index";
import type { PackagePin } from "../src/index";
import { sampleElement } from "./sample-element";

const uri = "https://packages.example/score/element.json";

const bytes = new TextEncoder().encode("export default {}");

const manifest = new TextEncoder().encode(
  JSON.stringify(manifestOf(sampleElement, "element.js", await sha256Of(bytes))),
);

const origin = { uri, digest: await digestOf(manifest) };

function world(pin: PackagePin) {
  const source = `<world id="desk" version="5" space="2d">
 <component id="view" name="example.stage" declaration="1.0.0" implementation="1.0.0" package.uri="${pin.uri}" package.digest="${pin.digest}" />
 <component id="second" name="example.stage" declaration="1.0.0" package.uri="${pin.uri}" package.digest="${pin.digest}" />
 <document id="score" target="test" format="example.score" />
 <entity id="panel" kind="stage" position.x="0" position.y="0" component="view" document="score" />
 </world>`;
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error(JSON.stringify(table.diagnostics));
  }
  const saved = openWorldSource(worldToSource(table.value));
  if (!saved.ok) {
    throw new Error("Save failed");
  }
  const projected = projectWorld(saved.value);
  if (!projected.ok) {
    throw new Error("Projection failed");
  }
  return projected.value;
}

function host(data = manifest, entry = bytes) {
  const calls: string[] = [];
  return {
    calls,
    fetch(url: string) {
      calls.push(url);
      return Promise.resolve(new Response(url === uri ? data : entry));
    },
    run(content: Uint8Array) {
      calls.push("run");
      expect(content).toEqual(bytes);
      return Promise.resolve({ default: sampleElement });
    },
  };
}

test("a trusted manifest is loaded once and binds the exact view after reopen", async () => {
  const snapshot = world(origin);
  const access = host();
  const results = await resolvePinnedPackages(snapshot, [origin], access);
  expect(access.calls).toEqual([uri, new URL("element.js", uri).href, "run"]);
  expect(results.get("second")?.ok).toBe(true);
  const registry = new ElementRegistry();
  registry.install(sampleElement);
  const mount = mountsOf(snapshot).get("panel");
  const result = results.get("view");
  if (!mount || !result?.ok) {
    throw new Error("Pin failed");
  }
  expect(registry.find(mount)).toMatchObject({ state: "incompatible" });
  registry.install(result.element);
  expect(registry.find(mount)).toBe(result.element);
  const changed = {
    ...mount,
    element: { ...mount.element, package: { ...origin, digest: "changed" } },
  };
  expect(
    registry.mount(
      changed,
      {
        open() {
          throw new Error("Do not request access");
        },
      },
      { mode: "edit", changed() {} },
    ),
  ).toMatchObject({ state: "incompatible" });
});

test("unapproved URI or digest never triggers a request", async () => {
  for (const pin of [
    { ...origin, uri: "https://unknown.example/element.json" },
    { ...origin, digest: "bad" },
  ]) {
    const access = host();
    const results = await resolvePinnedPackages(world(pin), [origin], access);
    expect(results.get("view")?.ok).toBe(false);
    expect(access.calls).toEqual([]);
  }
});

test("manifest and entry are independently checked before execution", async () => {
  for (const access of [host(bytes), host(manifest, manifest)]) {
    const results = await resolvePinnedPackages(world(origin), [origin], access);
    expect(results.get("view")?.ok).toBe(false);
    expect(access.calls).not.toContain("run");
  }
});

test("a document loads an independently packed element through the default loader", async () => {
  const out = await mkdtemp(join(tmpdir(), "world-pin-"));
  await packElement(join(import.meta.dir, "sample-element.ts"), "sampleElement", out);
  const path = join(out, "element.json");
  const pin = { uri: pathToFileURL(path).href, digest: await digestOf(await readFile(path)) };
  const snapshot = world(pin);
  const result = (await resolvePinnedPackages(snapshot, [pin])).get("view");
  expect(result?.ok && result.element.declaration.package).toEqual(pin);
});

test("a provider cannot substitute a different default for a verified manifest", async () => {
  const access = host();
  const results = await resolvePinnedPackages(world(origin), [origin], {
    ...access,
    run: async (content) => {
      const module = await access.run(content);
      return { ...module, createWorldProvider: () => ({ element: { ...module.default } }) };
    },
  });
  expect(results.get("view")).toMatchObject({
    ok: false,
    reason: "Provider default differs from the manifest element",
  });
});

test("additional provider views must have distinct names and support the source format", () => {
  const provider = createWorldProvider();
  expect(provider.element).toBe(dial);
  for (const second of [
    dial,
    { ...dial, declaration: { ...dial.declaration, name: "other" }, formats: ["unrelated"] },
  ]) {
    expect(() => {
      checkProvider({ ...provider, elements: [dial, second] });
    }).toThrow();
  }
});
