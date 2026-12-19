import { catalogHost } from "./catalog-host";
import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createAllocator, parseDocument, toTable } from "ml-collab-codec";
import {
  digestOf,
  mountsOf,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import type { PackagePin, LiveDocument } from "@canvas-ir/world-document";
import type { Provider } from "../src/world/shell-formats";

type Host = typeof catalogHost;

const pair = { formatId: "runtime-gauge", schemaVersion: "1" };

async function buildHost() {
  const outdir = await mkdtemp(join(tmpdir(), "catalog-host-"));
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "catalog-host.ts")],
    target: "browser",
    outdir,
  });
  if (!build.success || !build.outputs[0]) {
    throw new AggregateError(build.logs);
  }
  const path = build.outputs[0].path;
  expect(await readFile(path, "utf8")).not.toContain(pair.formatId);
  const built = (await import(path)) as { catalogHost: Host };
  expect(built.catalogHost.installOffer).not.toBe(catalogHost.installOffer);
  return built.catalogHost;
}

async function publish() {
  const folder = await mkdtemp(join(tmpdir(), "gauge-"));
  const pack = Bun.spawn(
    [process.execPath, "scripts/pack-element.ts", "test/sample-provider.ts", "dial", folder],
    {
      cwd: join(import.meta.dir, "../../world-document"),
      stdout: "ignore",
    },
  );
  if ((await pack.exited) !== 0) {
    throw new Error("Could not pack sample provider");
  }
  const path = join(folder, "element.json");
  return { uri: pathToFileURL(path).href, digest: await digestOf(await readFile(path)) };
}

function reopen(space: string, pin: PackagePin) {
  const origin = `package.uri="${pin.uri}" package.digest="${pin.digest}"`;
  const source = `<world id="demo" version="5" space="${space}">
 <component id="one" name="example.dial" declaration="1.0.0" ${origin}/>
 <component id="two" name="example.strip" declaration="1.0.0" ${origin}/>
 <component id="gone" name="example.absent" declaration="1.0.0" ${origin}/>
 <document id="ref" target="shared" format="example.gauge" format-version="1"/>
 <entity id="left" kind="gauge" position.x="0" position.y="0" component="one" document="ref"/>
 <entity id="right" kind="gauge" position.x="5" position.y="0" component="two" document="ref"/>
 </world>`;
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error(JSON.stringify(table.diagnostics));
  }
  const saved = openWorldSource(worldToSource(table.value));
  if (!saved.ok) {
    throw new Error("Save failed");
  }
  const world = projectWorld(saved.value);
  if (!world.ok) {
    throw new Error("Projection failed");
  }
  return world.value;
}

function live(provider: Provider): LiveDocument {
  const parsed = parseDocument('<gauge id="demo" value="42" />', provider.schema);
  if (!parsed.ok) {
    throw new Error(JSON.stringify(parsed.diagnostics));
  }
  const table = toTable(parsed.value, createAllocator());
  return {
    format: provider.format,
    formatVersion: "1",
    writable: false,
    table: () => table,
    edit: () => ({ ok: false, reason: "Read-only" }),
    subscribe: () => () => undefined,
  };
}

async function checkViews(host: Host, pin: PackagePin, space: string) {
  const world = reopen(space, pin);
  const results = await host.resolvePinnedPackages(world, [pin]);
  expect(results.get("gone")?.ok).toBe(false);
  const registry = new host.ElementRegistry();
  for (const result of results.values()) {
    if (result.ok) {
      registry.install(result.element);
    }
  }
  const provider = host.hosted(pair);
  if (!provider) {
    throw new Error("Provider unavailable");
  }
  const document = live(provider);
  const widths = [];
  for (const mount of mountsOf(world).values()) {
    expect(host.providerFor(mount.ref, mount.element)).toBe(provider);
    const found = registry.mount(mount, { open: () => document }, { mode: "edit", changed() {} });
    if (found.state !== "mounted") {
      throw new Error(found.reason);
    }
    widths.push(found.element.space().x);
    expect(found.element.nodes()[0]?.label).toBe("42");
    found.element.dispose();
  }
  expect(widths.sort((one, two) => one - two)).toEqual([1, 2]);
}

async function picker(host: Host) {
  const formats: string[] = [];
  const documents = new host.ShellDocuments((request) => {
    if ("formats" in request) {
      formats.push(...request.formats.map((entry) => entry.formatId));
    }
    return Promise.resolve({ status: "forbidden" });
  }, "https://example.org");
  await documents.choose();
  documents.dispose();
  return formats;
}

test("one unchanged host discovers a later package, then reopens two pinned views on a desk and in a room", async () => {
  const host = await buildHost();
  const initial = await picker(host);
  const pin = await publish();
  const offer = { ...pair, package: pin };
  expect((await host.installOffer({ ...offer, package: { ...pin, digest: "bad" } }, {})).ok).toBe(
    false,
  );
  expect((await host.installOffer({ ...offer, schemaVersion: "2" }, {})).ok).toBe(false);
  expect(await picker(host)).toEqual(initial);
  expect(await host.installOffer(offer, {})).toEqual({ ok: true });
  expect((await host.installOffer(offer, {})).ok).toBe(false);
  expect(await picker(host)).toEqual([...initial, pair.formatId]);
  for (const space of ["2d", "3d"]) {
    await checkViews(host, pin, space);
  }
});
