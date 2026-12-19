import { matchesPin } from "./components";
import { loadElementPackage } from "./element-packages";
import type { LoadResult, PackageAccess } from "./element-packages";
import type { PackagePin, WorldComponent, WorldSnapshot } from "./model";

function key({ uri, digest }: PackagePin) {
  return JSON.stringify([uri, digest]);
}

function bind(pin: WorldComponent, origin: PackagePin, result: LoadResult): LoadResult {
  if (!result.ok) {
    return result;
  }
  const views = result.provider?.elements ?? [result.element];
  const element = views.find((view) => view.declaration.name === pin.name);
  if (!element) {
    return { ok: false, reason: "Package does not export the pinned view" };
  }
  const declaration = { ...element.declaration, package: origin };
  if (!matchesPin(pin, declaration)) {
    return { ok: false, reason: "Package does not implement the pinned component" };
  }
  return {
    ok: true,
    manifest: result.manifest,
    element: {
      declaration,
      formats: element.formats,
      modes: element.modes,
      mount: element.mount.bind(element),
    },
  };
}

/** Only host-approved manifest URLs and digests can trigger a request or execute code.
 * Identical pins share one load in this document. Failure stays local to that component. */
export async function resolvePinnedPackages(
  world: WorldSnapshot,
  trusted: readonly PackagePin[],
  access: PackageAccess = {},
): Promise<ReadonlyMap<string, LoadResult>> {
  const approved = new Set(trusted.map(key));
  const loads = new Map<string, Promise<LoadResult>>();
  const results = new Map<string, LoadResult>();
  for (const pin of world.components.values()) {
    const origin = pin.package;
    if (!origin) {
      continue;
    }
    const id = key(origin);
    if (!approved.has(id)) {
      results.set(pin.id, { ok: false, reason: "Package is not approved by this host" });
      continue;
    }
    const load =
      loads.get(id) ?? loadElementPackage(origin.uri, { ...access, manifestDigest: origin.digest });
    loads.set(id, load);
    results.set(pin.id, bind(pin, origin, await load));
  }
  return results;
}
