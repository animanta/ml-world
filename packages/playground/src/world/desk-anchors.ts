import { insertEntity } from "@canvas-ir/world-document";
import type { ElementAnchor, WorldEntity } from "@canvas-ir/world-document";
import type { Point } from "canvas-ir";
import type { ShellWorldAuthoring } from "./shell-authoring";
import { deskExtent, deskFrame, placePanel } from "./mount-placement";

export interface ViewRequest {
  entity: WorldEntity;
  units: number;
  view: NonNullable<ElementAnchor["offer"]>;
  position: Point;
}

export async function addView(authoring: ShellWorldAuthoring, request: ViewRequest) {
  const { entity, view, units, position } = request;
  const { componentId, documentId } = entity;
  if (
    !componentId ||
    !documentId ||
    authoring.world.entities.get(entity.id)?.documentId !== documentId
  ) {
    throw new Error("This document is no longer mounted.");
  }
  await authoring.edit((builder) => {
    insertEntity(builder, {
      id: "view-" + crypto.randomUUID(),
      kind: entity.kind,
      component: componentId,
      document: documentId,
      extent: deskExtent(view.extent, units),
      position,
      rotation: { angle: 0 },
      parameters: view.parameters,
    });
  });
}

interface Surface {
  entity: WorldEntity;
  size: Point;
  units: number;
  nativeUnits: number;
}

export function beside(source: Surface, size: Point, entries: Surface[]) {
  const others = entries.map(({ entity, units, size }) => ({
    position: entity.worldPosition,
    rotation: entity.worldRotation,
    extent: deskExtent(size, units),
  }));
  const panel = {
    position: source.entity.worldPosition,
    extent: deskExtent(size, source.nativeUnits),
  };
  const position = placePanel(panel, others);
  return { position, frame: deskFrame(panel, position, others) };
}
