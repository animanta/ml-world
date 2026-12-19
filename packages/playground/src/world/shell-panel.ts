import { insertEntity, pinComponent } from "@canvas-ir/world-document";
import type {
  ElementPackage,
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import type { ChangeBuilder, JsonObject } from "ml-collab-codec";
import { boards, providerFor } from "./shell-formats";

const PIN = "pin:world-mount";

function unused(world: WorldSnapshot, stem: string): string {
  let n = 1;
  const id = () => `${stem}-${String(n)}`;
  while (world.entities.has(id()) || world.documents.has(id())) {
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
  }: { provider: typeof boards; view: ElementPackage; target: string; schemaVersion: string },
  panel: {
    position: WorldPosition;
    rotation: WorldRotation;
    extent: WorldPosition;
    parameters: JsonObject;
  },
) {
  const pin = provider === boards ? PIN : "pin:" + view.declaration.name;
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
