import { loadElementPackage } from "@canvas-ir/world-document";
import type { WorldProvider, PackageAccess, PackagePin } from "@canvas-ir/world-document";
import { hosted, installProvider } from "./shell-formats";
import type { HostedPair } from "./shell-formats";

/** Supplied by a trusted host, never by the World being opened. */
export interface ProviderOffer extends HostedPair {
  readonly package: PackagePin;
}

/** Install before creating the picker and display layers. A failed offer leaves other formats usable. */
export async function installOffer(offer: ProviderOffer, access: PackageAccess) {
  if (hosted(offer)) {
    return { ok: false, reason: "Already installed" } as const;
  }
  const { uri, digest } = offer.package;
  if (!digest) {
    return { ok: false, reason: "Missing manifest digest" } as const;
  }
  const result = await loadElementPackage(uri, { ...access, manifestDigest: digest });
  if (!result.ok) {
    return result;
  }
  const { provider } = result;
  if (
    !provider ||
    offer.formatId !== provider.pair.formatId ||
    offer.schemaVersion !== provider.pair.schemaVersion
  ) {
    return { ok: false, reason: "Package does not provide the offered format" } as const;
  }
  return register(provider, offer.package);
}

function register(provider: WorldProvider, pin: PackagePin) {
  try {
    installProvider(provider, pin);
    return { ok: true } as const;
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Invalid provider",
    } as const;
  }
}
