import { defineDocumentSchema } from "ml-collab-codec";
import type { DocumentSchemaDefinition } from "ml-collab-codec";
import { worldSchema } from "@canvas-ir/world-document";
import type { ElementPackage, WorldDocumentRef } from "@canvas-ir/world-document";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import { shellWorldDefinition } from "./shell-authoring";

function provider(definition: DocumentSchemaDefinition, element: ElementPackage, kind: string) {
  return {
    format: definition === shellWorldDefinition ? worldSchema.id : definition.id,
    element,
    kind,
    pair: { formatId: definition.id, schemaVersion: definition.version },
    schema: defineDocumentSchema(definition),
  };
}

export const boards = provider(shellWorldDefinition, worldMountElement, "board");

export const providers = [boards];

export type Provider = typeof boards;

/** Called by the build-generated entry before either host opens. */
export function installStage(definition: DocumentSchemaDefinition, element: ElementPackage) {
  if (
    definition.id !== "harmony.score" ||
    definition.version !== "1" ||
    element.declaration.name !== "harmony.stage" ||
    !element.formats.includes(definition.id) ||
    !element.modes.includes("edit")
  ) {
    throw new Error("Incompatible stage package");
  }
  providers.push(provider(definition, element, "stage"));
}

export function providerFor(ref: WorldDocumentRef) {
  return providers.find(
    ({ format, pair }) =>
      ref.format === format &&
      ref.revision === undefined &&
      (ref.formatVersion === undefined || ref.formatVersion === pair.schemaVersion),
  );
}
