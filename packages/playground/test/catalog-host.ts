// Built before a provider is published. This host imports no external providers.
import { installOffer } from "../src/world/provider-catalog";
import { hosted, providerFor } from "../src/world/shell-formats";
import { ShellDocuments } from "../src/world/shell-mounts";
import { resolvePinnedPackages, ElementRegistry } from "@canvas-ir/world-document";

export const catalogHost = {
  installOffer,
  hosted,
  providerFor,
  ShellDocuments,
  resolvePinnedPackages,
  ElementRegistry,
};
