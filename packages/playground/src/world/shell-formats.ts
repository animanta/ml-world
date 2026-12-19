import { defineDocumentSchema } from "ml-collab-codec";
import type { DocumentSchemaDefinition } from "ml-collab-codec";
import { matchesPin, worldSchema } from "@canvas-ir/world-document";
import type {
  PackagePin,
  ElementPackage,
  WorldDocumentRef,
  WorldComponent,
} from "@canvas-ir/world-document";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import { shellWorldDefinition, shellWorldV4Definition } from "./shell-authoring";

export interface HostedPair {
  readonly formatId: string;
  readonly schemaVersion: string;
}

export interface Provider {
  readonly format: string;
  readonly kind: string;
  readonly definition: DocumentSchemaDefinition;
  readonly pair: HostedPair;
  readonly schema: ReturnType<typeof defineDocumentSchema>;
  readonly element: ElementPackage;
  readonly elements: readonly ElementPackage[];
  readonly deskUnitsPerMeter: number;
}

export const boards: Provider = {
  format: worldSchema.id,
  kind: "board",
  definition: shellWorldDefinition,
  pair: { formatId: shellWorldDefinition.id, schemaVersion: shellWorldDefinition.version },
  schema: defineDocumentSchema(shellWorldDefinition),
  element: worldMountElement,
  elements: [worldMountElement],
  deskUnitsPerMeter: 1,
};

export const previousBoards: Provider = {
  ...boards,
  definition: shellWorldV4Definition,
  schema: defineDocumentSchema(shellWorldV4Definition),
  pair: { formatId: boards.pair.formatId, schemaVersion: shellWorldV4Definition.version },
};

export const providers = [boards, previousBoards];

export function isBoard(provider: Provider) {
  return provider === boards || provider === previousBoards;
}

export function addLabel() {
  return providers.some((provider) => !isBoard(provider)) ? "Add document" : "Add board";
}

export function hosted({ formatId, schemaVersion }: HostedPair) {
  return providers.find(
    ({ pair }) => pair.formatId === formatId && pair.schemaVersion === schemaVersion,
  );
}

function validViews({ element, elements, format }: Provider) {
  const names = new Set<string>();
  for (const view of elements) {
    const { name } = view.declaration;
    if (names.has(name) || !view.formats.includes(format) || !view.modes.includes("edit")) {
      return false;
    }
    names.add(name);
  }
  return elements.includes(element);
}

/** One trusted package supplies a hosted schema and all its compatible views. */
export function installProvider(provider: Provider, origin?: PackagePin) {
  const { definition, pair, deskUnitsPerMeter } = provider;
  if (
    pair.formatId !== definition.id ||
    pair.schemaVersion !== definition.version ||
    hosted(pair) ||
    !Number.isFinite(deskUnitsPerMeter) ||
    deskUnitsPerMeter <= 0 ||
    !validViews(provider)
  ) {
    throw new Error("Incompatible or duplicate mount provider");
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
      ? providers.filter((entry) => entry !== previousBoards)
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
