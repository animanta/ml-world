// Element packages published on their own, outside the host's code: a
// manifest (`element.json`) beside one bundled ES module. The manifest says
// what the element is (name and versions, formats, modes) and the module's
// SHA-256. A host fetches the manifest, fetches the module, checks its digest,
// runs exactly those bytes, and checks that the package it exports is the one
// the manifest describes. Hosts that may not load code at run time bundle the
// same module into their own release instead.
import { providerIn } from "./world-provider";
import type { WorldProvider } from "./world-provider";
import { digestOf } from "./resources";
import type { ElementMode, ElementPackage } from "./mounts";

/** What `element.json` says about an element package. */
export interface ElementManifest {
  readonly name: string;
  /** The declaration version Worlds pin. */
  readonly declaration: string;
  readonly implementation: string;
  readonly formats: readonly string[];
  readonly modes: readonly ElementMode[];
  /** The bundled ES module, relative to the manifest; its default export is the `ElementPackage`. */
  readonly entry: string;
  /** The module's SHA-256, in lowercase hex. */
  readonly sha256: string;
}

export type ManifestResult =
  | { readonly ok: true; readonly manifest: ElementManifest }
  | { readonly ok: false; readonly reason: string };

const MODES: readonly ElementMode[] = ["edit", "present", "render"];

const VERSION = /^\d+\.\d+\.\d+$/u;

function strings(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

const isVersion = (value: unknown) => typeof value === "string" && VERSION.test(value);

/** Each field of a manifest, and what makes it valid. */
const FIELDS: readonly (readonly [keyof ElementManifest, (value: unknown) => boolean])[] = [
  ["name", (value) => typeof value === "string" && value.length > 0],
  ["declaration", isVersion],
  ["implementation", isVersion],
  ["formats", (value) => strings(value) && value.length > 0],
  [
    "modes",
    (value) =>
      strings(value) &&
      value.length > 0 &&
      value.every((mode) => MODES.some((known) => known === mode)),
  ],
  [
    "entry",
    (value) =>
      typeof value === "string" && /^[\w-][\w./-]*\.js$/u.test(value) && !value.includes(".."),
  ],
  ["sha256", (value) => typeof value === "string" && /^[0-9a-f]{64}$/u.test(value)],
];

function fieldProblem(value: Record<string, unknown>): string | undefined {
  return FIELDS.find(([key, valid]) => !valid(value[key]))?.[0];
}

/** Reads `element.json`, or says which field is wrong. */
export function readElementManifest(json: unknown): ManifestResult {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { ok: false, reason: "The manifest is not an object" };
  }
  const problem = fieldProblem(json as Record<string, unknown>);
  return problem
    ? { ok: false, reason: `The manifest's ${problem} is missing or not valid` }
    : { ok: true, manifest: json as ElementManifest };
}

/** The SHA-256 of some bytes, in lowercase hex. */
export async function sha256Of(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Whether a package is the one its manifest describes. */
function mismatch(found: ElementPackage, manifest: ElementManifest): string | undefined {
  const { declaration } = found.declaration;
  const same = (one: readonly string[], two: readonly string[]) =>
    one.length === two.length && one.every((item) => two.includes(item));
  if (
    found.declaration.name !== manifest.name ||
    declaration !== manifest.declaration ||
    found.declaration.implementation !== manifest.implementation
  ) {
    return `The module is ${found.declaration.name} ${declaration}, not ${manifest.name} ${manifest.declaration}`;
  }
  if (!same(found.formats, manifest.formats) || !same(found.modes, manifest.modes)) {
    return "The module's formats or modes differ from its manifest";
  }
  return undefined;
}

export type LoadResult =
  | {
      readonly ok: true;
      readonly element: ElementPackage;
      readonly provider?: WorldProvider;
      readonly manifest: ElementManifest;
    }
  | { readonly ok: false; readonly reason: string };

/** How a host reaches a package: by default the page's `fetch`, and running verified bytes from a blob. */
export interface PackageAccess {
  /** Digest of the manifest bytes supplied independently by the trusted host. */
  readonly manifestDigest?: string;
  readonly fetch?: (url: string) => Promise<Response>;
  readonly run?: (bytes: Uint8Array) => Promise<unknown>;
}

async function runBytes(bytes: Uint8Array): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
  try {
    return (await import(url)) as unknown;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function packageIn(module: unknown): ElementPackage | undefined {
  const found = (module as { default?: unknown } | undefined)?.default as
    Partial<ElementPackage> | undefined;
  return found?.declaration && typeof found.mount === "function"
    ? (found as ElementPackage)
    : undefined;
}

/** The manifest's module, if its bytes match the manifest's digest. */
async function verifiedEntry(
  manifest: ElementManifest,
  manifestUrl: string,
  get: (url: string) => Promise<Response>,
): Promise<Uint8Array | string> {
  const response = await get(new URL(manifest.entry, manifestUrl).href);
  if (!response.ok || response.redirected) {
    return "Package entry unavailable";
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return (await sha256Of(bytes)) === manifest.sha256
    ? bytes
    : `${manifest.entry} does not match its manifest's digest`;
}

/** The package a verified module exports, if it is the one its manifest describes. */
function checked(module: unknown, manifest: ElementManifest): LoadResult {
  const found = packageIn(module);
  if (!found) {
    return { ok: false, reason: `${manifest.entry} exports no element package` };
  }
  const wrong = mismatch(found, manifest);
  if (wrong) {
    return { ok: false, reason: wrong };
  }
  const provider = providerIn(module, found);
  return { ok: true, element: found, manifest, ...(provider ? { provider } : {}) };
}

async function load(manifestUrl: string, access: PackageAccess): Promise<LoadResult> {
  const get = access.fetch ?? ((url: string) => fetch(url));
  const response = await get(manifestUrl);
  const read = await readManifest(response, access.manifestDigest);
  if (!read.ok) {
    return read;
  }
  const bytes = await verifiedEntry(read.manifest, manifestUrl, get);
  if (typeof bytes === "string") {
    return { ok: false, reason: bytes };
  }
  return checked(await (access.run ?? runBytes)(bytes), read.manifest);
}

/**
 * Loads one published element package from its manifest's URL: the module
 * runs only if its bytes match the manifest's digest, and the package is
 * returned only if it is the one the manifest describes.
 */
export async function loadElementPackage(
  manifestUrl: string,
  access: PackageAccess = {},
): Promise<LoadResult> {
  try {
    return await load(manifestUrl, access);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** The manifest that describes a package, for a bundled module whose SHA-256 is `sha256`. */
export function manifestOf(
  element: ElementPackage,
  entry: string,
  sha256: string,
): ElementManifest {
  const { name, declaration, implementation } = element.declaration;
  return {
    name,
    declaration,
    implementation,
    formats: [...element.formats],
    modes: [...element.modes],
    entry,
    sha256,
  };
}

async function readManifest(
  response: Response,
  digest: string | undefined,
): Promise<ManifestResult> {
  if (!response.ok || response.redirected) {
    return { ok: false, reason: "Manifest unavailable" };
  }
  const data = new Uint8Array(await response.arrayBuffer());
  if (digest !== undefined && (await digestOf(data)) !== digest) {
    return { ok: false, reason: "Manifest does not match its pinned digest" };
  }
  return readElementManifest(JSON.parse(new TextDecoder().decode(data)));
}
