import type { DocumentSchemaDefinition } from "ml-collab-codec";
import type { ElementPackage } from "./mounts";

/** An independently packed application offers one schema and several views of it. */
export interface WorldProvider {
  readonly format: string;
  readonly kind: string;
  readonly definition: DocumentSchemaDefinition;
  readonly pair: { readonly formatId: string; readonly schemaVersion: string };
  readonly element: ElementPackage;
  readonly elements: readonly ElementPackage[];
  readonly deskUnitsPerMeter: number;
}

function nonempty(value: unknown) {
  return typeof value === "string" && value.length > 0;
}

function compatible(view: ElementPackage, format: string) {
  const { name, declaration, implementation } = view.declaration;
  const version = /^\d+\.\d+\.\d+$/u;
  return (
    nonempty(name) &&
    version.test(declaration) &&
    version.test(implementation) &&
    typeof view.mount === "function" &&
    Array.isArray(view.formats) &&
    view.formats.includes(format) &&
    Array.isArray(view.modes) &&
    view.modes.includes("edit")
  );
}

function validViews({ element, elements, format }: WorldProvider) {
  const names = new Set<string>();
  for (const view of elements) {
    if (!compatible(view, format) || names.has(view.declaration.name)) {
      return false;
    }
    names.add(view.declaration.name);
  }
  return elements.includes(element);
}

export function checkProvider(provider: WorldProvider): void {
  const { definition, pair, deskUnitsPerMeter } = provider;
  if (
    pair.formatId !== definition.id ||
    pair.schemaVersion !== definition.version ||
    !Number.isFinite(deskUnitsPerMeter) ||
    deskUnitsPerMeter <= 0 ||
    !Array.isArray(provider.elements) ||
    !validViews(provider)
  ) {
    throw new Error("Incompatible mount provider");
  }
  checkIdentity(provider);
}

function checkIdentity(provider: WorldProvider) {
  if (
    !nonempty(provider.pair.formatId) ||
    !nonempty(provider.pair.schemaVersion) ||
    !nonempty(provider.kind) ||
    !nonempty(provider.format)
  ) {
    throw new Error("Missing provider kind or format");
  }
}

/** Only inspect exports of an already verified module. Its manifest describes the default view. */
export function providerIn(module: unknown, element: ElementPackage): WorldProvider | undefined {
  const { createWorldProvider } = module as { createWorldProvider?: () => WorldProvider };
  if (createWorldProvider === undefined) {
    return undefined;
  }
  const provider = createWorldProvider();
  if (provider.element !== element) {
    throw new Error("Provider default differs from the manifest element");
  }
  checkProvider(provider);
  return provider;
}
