import { panelHasLinks } from "./desk-links";
import { insertEntity, pinComponent, matchesPin } from "@canvas-ir/world-document";
import type {
  ElementPackage,
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import type { ChangeBuilder, JsonObject } from "ml-collab-codec";
import { isBoard, providerFor } from "./shell-formats";

import type { Provider } from "./shell-formats";

const PIN = "pin:world-mount";

function unused(world: WorldSnapshot, stem: string): string {
  let n = 1;
  const id = () => `${stem}-${String(n)}`;
  while (world.entities.has(id()) || world.documents.has(id()) || panelHasLinks(world, id())) {
    n += 1;
  }
  return id();
}

export function panelWriter(
  world: WorldSnapshot,
  {
    provider,
    view,
    target,
    schemaVersion,
  }: { provider: Provider; view: ElementPackage; target: string; schemaVersion: string },
  panel: {
    position: WorldPosition;
    rotation: WorldRotation;
    extent: WorldPosition;
    parameters: JsonObject;
  },
) {
  const pin = isBoard(provider) && view === provider.element ? PIN : viewPin(world, view);
  const ref = [...world.documents.values()].find(
    (entry) => providerFor(entry) === provider && entry.target === target,
  )?.id;
  return (builder: ChangeBuilder) => {
    pinComponent(builder, pin, view.declaration);
    const document = ref ?? unused(world, "board-ref");
    if (!ref) {
      const root = builder.read("$root");
      builder.insertNode("$root", root?.children.length ?? 0, {
        tag: "document",
        id: document,
        props: { format: provider.format, formatVersion: schemaVersion, target },
      });
    }
    insertEntity(builder, {
      id: unused(world, provider.kind),
      kind: provider.kind,
      component: pin,
      document,
      ...panel,
    });
  };
}

function viewPin(world: WorldSnapshot, view: ElementPackage) {
  const { name, package: origin } = view.declaration;
  if (!origin) {
    return "pin:" + name;
  }
  const existing = [...world.components.values()].find(
    (pin) => pin.package && matchesPin(pin, view.declaration),
  );
  if (existing) {
    return existing.id;
  }
  let index = 1;
  while (world.components.has("pin:" + name + ":" + String(index))) {
    index += 1;
  }
  return "pin:" + name + ":" + String(index);
}
