import { sampleViews } from "./sample-view";
import { defineDocumentSchema } from "ml-collab-codec";
import { checkProvider, matchesPin, worldSchema } from "@canvas-ir/world-document";
import type {
  PackagePin,
  WorldProvider,
  WorldDocumentRef,
  WorldComponent,
} from "@canvas-ir/world-document";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import {
  shellWorldDefinition,
  shellWorldV5Definition,
  shellWorldV4Definition,
} from "./shell-authoring";

export type HostedPair = WorldProvider["pair"];

export interface Provider extends WorldProvider {
  readonly schema: ReturnType<typeof defineDocumentSchema>;
}

export const boards: Provider = {
  format: worldSchema.id,
  kind: "board",
  definition: shellWorldDefinition,
  pair: { formatId: shellWorldDefinition.id, schemaVersion: shellWorldDefinition.version },
  schema: defineDocumentSchema(shellWorldDefinition),
  element: worldMountElement,
  elements: [worldMountElement, ...sampleViews.values()],
  deskUnitsPerMeter: 1,
};

export const previousBoards: Provider = {
  ...boards,
  definition: shellWorldV4Definition,
  schema: defineDocumentSchema(shellWorldV4Definition),
  pair: { formatId: boards.pair.formatId, schemaVersion: shellWorldV4Definition.version },
};

export const versionFiveBoards: Provider = {
  ...boards,
  definition: shellWorldV5Definition,
  schema: defineDocumentSchema(shellWorldV5Definition),
  pair: { formatId: boards.pair.formatId, schemaVersion: shellWorldV5Definition.version },
};

export const providers = [boards, versionFiveBoards, previousBoards];

export function isBoard(provider: Provider) {
  return provider === boards || provider === versionFiveBoards || provider === previousBoards;
}

export function addLabel() {
  return providers.some((provider) => !isBoard(provider)) ? "Add document" : "Add board";
}

export function hosted({ formatId, schemaVersion }: HostedPair) {
  return providers.find(
    ({ pair }) => pair.formatId === formatId && pair.schemaVersion === schemaVersion,
  );
}

/** One trusted package supplies a hosted schema and all its compatible views. */
export function installProvider(provider: WorldProvider, origin?: PackagePin) {
  checkProvider(provider);
  const { definition, pair } = provider;
  if (hosted(pair)) {
    throw new Error("Duplicate mount provider");
  }
  const elements = provider.elements.map((view) =>
    origin
      ? {
          declaration: { ...view.declaration, package: origin },
          modes: view.modes,
          formats: view.formats,
          mount: view.mount.bind(view),
        }
      : view,
  );
  const element = elements[provider.elements.indexOf(provider.element)];
  if (!element) {
    throw new Error("Missing default view");
  }
  providers.push({ ...provider, element, elements, schema: defineDocumentSchema(definition) });
}

/** A portable reference may use a standalone alias declared by the pinned view. */
export function providerFor(ref: WorldDocumentRef, pin?: WorldComponent) {
  if (ref.revision !== undefined) {
    return undefined;
  }
  const choices =
    ref.formatVersion === undefined
      ? providers.filter((entry) => entry === boards || !isBoard(entry))
      : providers;
  const matches = choices.filter(
    ({ pair, elements }) =>
      (ref.formatVersion === undefined || ref.formatVersion === pair.schemaVersion) &&
      elements.some(
        ({ formats, declaration }) =>
          formats.includes(ref.format) && (!pin || matchesPin(pin, declaration)),
      ),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
