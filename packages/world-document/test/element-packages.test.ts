import { expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadElementPackage, readElementManifest } from "../src/index";
import { packElement } from "../scripts/pack-element";

const ENTRY = join(import.meta.dir, "sample-element.ts");

async function packed(): Promise<string> {
  const out = await mkdtemp(join(tmpdir(), "sample-element-"));
  await packElement(ENTRY, "sampleElement", out);
  return out;
}

test("a packed element loads from its manifest and is the package it describes", async () => {
  const out = await packed();
  const manifest = JSON.parse(await readFile(join(out, "element.json"), "utf8")) as unknown;
  expect(manifest).toMatchObject({
    name: "example.stage",
    declaration: "1.0.0",
    formats: ["example.score"],
    entry: "element.js",
  });
  const loaded = await loadElementPackage(pathToFileURL(join(out, "element.json")).href);
  expect(loaded.ok && loaded.element.declaration.name).toBe("example.stage");
  expect(loaded.ok && loaded.element.modes).toEqual(["edit", "present"]);
});

test("a module changed after packing is not run", async () => {
  const out = await packed();
  await writeFile(join(out, "element.js"), `${await readFile(join(out, "element.js"), "utf8")}\n;`);
  const loaded = await loadElementPackage(pathToFileURL(join(out, "element.json")).href);
  expect(loaded).toEqual({ ok: false, reason: "element.js does not match its manifest's digest" });
});

test("a manifest that does not describe its module is refused", async () => {
  const out = await packed();
  const path = join(out, "element.json");
  const manifest = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  await writeFile(path, JSON.stringify({ ...manifest, declaration: "2.0.0" }));
  const loaded = await loadElementPackage(pathToFileURL(path).href);
  expect(loaded.ok).toBe(false);
  expect(!loaded.ok && loaded.reason).toContain("not example.stage 2.0.0");
});

test("a manifest names a module beside it, by digest, with known modes", () => {
  const good = {
    name: "example.score",
    declaration: "1.0.0",
    implementation: "1.2.0",
    formats: ["example.score"],
    modes: ["edit", "render"],
    entry: "element.js",
    sha256: "a".repeat(64),
  };
  expect(readElementManifest(good).ok).toBe(true);
  expect(readElementManifest({ ...good, entry: "../other.js" })).toEqual({
    ok: false,
    reason: "The manifest's entry is missing or not valid",
  });
  expect(readElementManifest({ ...good, modes: ["play"] }).ok).toBe(false);
  expect(readElementManifest({ ...good, sha256: "nope" }).ok).toBe(false);
});
