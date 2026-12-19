// The host's installed elements, and mounting one for a mount in a World: the
// pinned element must be installed at a version that reads the pin, accept the
// referenced document's format and the host's mode, and the document must open
// for this viewer. Anything else leaves the mount read-only, with the reason.
import { matchesPin } from "./components";
import { STILL } from "./mounts";
import type {
  ElementMode,
  ElementPackage,
  ElementTime,
  LiveDocument,
  Mount,
  MountedElement,
} from "./mounts";

/** The host's way to open a referenced document live, under the viewer's own grants. */
export interface LiveDocumentSource {
  open(target: string): LiveDocument | "missing" | "forbidden" | "unavailable";
}

export type MountResult =
  | {
      readonly state: "mounted";
      readonly element: MountedElement;
      readonly installed: ElementPackage;
    }
  | {
      readonly state: "missing" | "incompatible" | "unsupported" | "forbidden" | "unavailable";
      readonly reason: string;
    };

type Refusal = Exclude<MountResult, { state: "mounted" }>;

/** The element packages a host has installed, newest declaration last. */
export class ElementRegistry {
  private readonly packages: ElementPackage[] = [];

  install(element: ElementPackage): void {
    const { name, declaration, package: origin } = element.declaration;
    const at = this.packages.findIndex(
      (entry) =>
        entry.declaration.name === name &&
        entry.declaration.declaration === declaration &&
        entry.declaration.package?.uri === origin?.uri &&
        entry.declaration.package?.digest === origin?.digest,
    );
    if (at >= 0) {
      this.packages[at] = element;
    } else {
      this.packages.push(element);
    }
  }

  /** The installed package that reads a mount's pin, or why there is none. */
  find(mount: Mount): ElementPackage | Refusal {
    const { name, declaration } = mount.element;
    const named = this.packages.filter((entry) => entry.declaration.name === name);
    if (!named.length) {
      return { state: "missing", reason: `${name} is not installed` };
    }
    const reader = [...named]
      .reverse()
      .find((entry) => matchesPin(mount.element, entry.declaration));
    return (
      reader ?? {
        state: "incompatible",
        reason: `${name} ${declaration} was saved; the installed versions cannot read it`,
      }
    );
  }

  /** Mount one mount's document with its element, or say why it stays read-only. */
  mount(mount: Mount, source: LiveDocumentSource, host: MountHost): MountResult {
    const found = this.find(mount);
    if ("state" in found) {
      return found;
    }
    const unsupported = supports(found, mount, host.mode);
    if (unsupported) {
      return unsupported;
    }
    const document = source.open(mount.ref.target);
    if (typeof document === "string") {
      return { state: document, reason: `${mount.ref.target} is ${document}` };
    }
    const element = found.mount({
      document,
      mode: host.mode,
      parameters: mount.entity.parameters ?? {},
      time: () => host.time?.() ?? STILL,
      changed: () => {
        host.changed();
      },
    });
    return { state: "mounted", element, installed: found };
  }
}

/** How the host runs mounts, where its playback stands, and how it hears that a mounted element changed. */
export interface MountHost {
  readonly mode: ElementMode;
  /** The host's playback; mounts see `STILL` when it has none. */
  time?(): ElementTime;
  changed(): void;
}

function supports(element: ElementPackage, mount: Mount, mode: ElementMode): Refusal | undefined {
  const { name } = element.declaration;
  if (!element.formats.includes(mount.ref.format)) {
    return { state: "unsupported", reason: `${name} does not mount ${mount.ref.format}` };
  }
  if (!element.modes.includes(mode)) {
    return { state: "unsupported", reason: `${name} does not run in ${mode} mode` };
  }
  return undefined;
}
