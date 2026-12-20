import { mountsOf, STILL } from "@canvas-ir/world-document";
import type {
  ElementRegistry,
  Mount,
  MountedElement,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import type { MountLayer } from "./mount-layer";
import { providerFor } from "./shell-formats";
import type { ShellDocuments } from "./shell-mounts";

function capture(mount: Mount, documents: Pick<ShellDocuments, "open">) {
  const source = documents.open(mount.ref.target);
  const provider = providerFor(mount.ref, mount.element);
  if (
    typeof source === "string" ||
    !provider ||
    provider.pair.schemaVersion !== source.formatVersion ||
    provider.format !== source.format
  ) {
    throw new Error("Open every mounted document with its installed view before rendering.");
  }
  const { document, verify, revision, historyEpoch } = source.snapshot();
  const { name, declaration, implementation } = mount.element;
  const pin = {
    mountId: mount.entity.id,
    referenceId: mount.ref.id,
    format: source.format,
    version: source.formatVersion,
    historyEpoch,
    revision,
    element: name,
    declaration,
    implementation,
    packageDigest: mount.element.package?.digest,
  };
  return { mount, pin, document, verify };
}

export function mountSources(world: WorldSnapshot, documents: Pick<ShellDocuments, "open">) {
  return [...mountsOf(world)]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([, mount]) => capture(mount, documents));
}

type Sources = ReturnType<typeof mountSources>;

export type MountPin = Sources[number]["pin"];

interface Host {
  registry: ElementRegistry;
  layer: Pick<MountLayer, "show" | "editable">;
  restore: () => void;
}

function renderElement(
  registry: ElementRegistry,
  { mount, document }: Pick<Sources[number], "mount" | "document">,
  time: () => typeof STILL,
) {
  const result = registry.mount(
    mount,
    { open: () => document },
    { mode: "render", time, changed: () => {} },
  );
  if (result.state !== "mounted") {
    throw new Error("A mounted view does not support rendering.");
  }
  return { mount, element: result.element };
}

function checkSources(sources: Sources) {
  const checks = sources.map((source) => source.verify);
  return () => {
    for (const check of checks) {
      check();
    }
  };
}

/** Hold one read-only revision for all samples, aborting on edits or access loss. */
export function mountFrames(sources: Sources, { registry, layer, restore }: Host) {
  let time = STILL;
  const shown: { mount: Mount; element: MountedElement }[] = [];
  const editable = layer.editable;
  const dispose = () => {
    for (const { element } of shown) {
      element.dispose();
    }
    layer.editable = editable;
    restore();
  };
  const verify = checkSources(sources);
  try {
    for (const { mount, document } of sources) {
      shown.push(renderElement(registry, { mount, document }, () => time));
    }
    layer.editable = false;
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    pins: sources.map((source) => source.pin),
    verify,
    dispose,
    draw(milliseconds: number) {
      verify();
      time = { seconds: milliseconds / 1000, playing: true, rate: 1 };
      layer.show(shown, time);
    },
  };
}
