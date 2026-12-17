// Other Animanta documents mounted live in a 3D room: each World the room
// references by a `document` element is opened through Shell as its own live
// connection, with the viewer's own rights to it, and shown on its mount's
// panel. An edit through a mount (dragging a card on a board) is saved in
// that document; a card dragged off its board is placed by the room.
import type { LiveDocument, LiveDocumentSource } from "@canvas-ir/world-document";
import { boards, providers } from "./shell-formats";
import type { Provider } from "./shell-formats";
import type { WorldConnection } from "./shell-authoring";
import { ShellLiveWorld } from "./shell-live-world";

/** Why Shell did not open, or stopped, a mounted document. */
export type MountFailure = "missing" | "forbidden" | "unavailable" | "unsupported";

interface MountFormat {
  readonly formatId: string;
  readonly schemaVersion: string;
}

export type MountReference = MountFormat & { readonly target: string };

type Selection = MountReference | { failure: MountFailure };

export type MountRequest = (
  | MountReference
  | {
      readonly formats: readonly MountFormat[];
      readonly target?: never;
    }
) & {
  readonly parentOrigin: string;
  readonly signal?: AbortSignal;
  readonly onEvents: (events: unknown) => void;
  readonly onClosed?: (reason: MountFailure) => void;
};

export type MountOutcome =
  | (MountReference & {
      readonly status: "opened";
      readonly connection: WorldConnection & { dispose(): void };
    })
  | { readonly status: MountFailure };

/** Shell's `mountDocument`, from the editor SDK. */
export type MountWorld = (request: MountRequest) => Promise<MountOutcome>;

/** Shell keeps at most this many documents mounted for one editor at a time. */
const MOUNT_LIMIT = 4;

function selected(ref: MountReference, known?: MountReference) {
  if (
    known &&
    (ref.target !== known.target ||
      ref.formatId !== known.formatId ||
      ref.schemaVersion !== known.schemaVersion)
  ) {
    return undefined;
  }
  return providers.find(
    ({ pair }) => ref.formatId === pair.formatId && ref.schemaVersion === pair.schemaVersion,
  );
}

/** Holds what Shell sends while a World is still connecting, then passes everything on. */
class Inbox {
  private readonly pending: unknown[] = [];

  private receive: ((events: unknown) => void) | undefined;

  take(events: unknown): void {
    if (this.receive) {
      this.receive(events);
    } else {
      this.pending.push(events);
    }
  }

  deliverTo(receive: (events: unknown) => void): void {
    for (const events of this.pending.splice(0)) {
      receive(events);
    }
    this.receive = receive;
  }
}

type Opening = ShellLiveWorld | MountFailure | "opening";

/** How a refusal reads to the room: a World Shell cannot show here is one it does not have. */
const AS_SOURCE = {
  missing: "missing",
  unsupported: "missing",
  forbidden: "forbidden",
  unavailable: "unavailable",
} as const;

/**
 * The Worlds this room has mounted through Shell, by target. A target is
 * requested once. Shell orders the confirmations and owns their deadlines.
 */
export class ShellDocuments implements LiveDocumentSource {
  private readonly opened = new Map<string, Opening>();

  private readonly pending = new Map<AbortController, string | undefined>();

  private targets = new Map<string, MountFormat>();

  private disposed = false;

  private get full() {
    const live = [...this.opened.values()].filter((value) => value instanceof ShellLiveWorld);
    return this.disposed || live.length + this.pending.size >= MOUNT_LIMIT;
  }

  /** Runs when a World opens, closes or changes elsewhere. */
  changed: () => void = () => undefined;

  constructor(
    private readonly mount: MountWorld,
    private readonly parentOrigin: string,
  ) {}

  open(target: string): LiveDocument | "missing" | "forbidden" | "unavailable" {
    const found = this.opened.get(target);
    if (found instanceof ShellLiveWorld) {
      return found;
    }
    return found === undefined || found === "opening" ? "unavailable" : AS_SOURCE[found];
  }

  /** Reconcile saved references. Removed targets release their own slots immediately. */
  request(targets: Iterable<string | MountReference>): void {
    const next = byTarget(targets);
    for (const [target, pair] of this.targets) {
      const replacement = next.get(target);
      if (
        replacement?.formatId !== pair.formatId ||
        replacement.schemaVersion !== pair.schemaVersion
      ) {
        this.remove(target);
      }
    }
    this.targets = next;
    for (const [target, pair] of next) {
      if (this.full) {
        break;
      }
      if (!this.opened.has(target)) {
        this.opened.set(target, "opening");
        void this.connect({ ...pair, target });
      }
    }
  }

  releaseUnused(target: string) {
    if (!this.targets.has(target)) {
      this.remove(target);
    }
  }

  private remove(target: string) {
    for (const [controller, key] of this.pending) {
      if (key === target) {
        this.pending.delete(controller);
        controller.abort();
      }
    }
    const found = this.opened.get(target);
    if (found instanceof ShellLiveWorld) {
      found.dispose();
    }
    this.opened.delete(target);
  }

  choose(): Promise<Selection> {
    if (this.full) {
      return Promise.resolve({ failure: "unavailable" });
    }
    return this.connect();
  }

  dispose() {
    this.disposed = true;
    for (const controller of this.pending.keys()) {
      controller.abort();
    }
    this.pending.clear();
    for (const key of this.opened.keys()) {
      this.remove(key);
    }
  }

  private async connect(known?: MountReference): Promise<Selection> {
    const target = known?.target;
    const controller = new AbortController();
    this.pending.set(controller, target);
    const inbox = new Inbox();
    const session: { world?: ShellLiveWorld | undefined; key?: string } = {};
    const outcome = await this.mount({
      parentOrigin: this.parentOrigin,
      ...(known ?? { formats: providers.map(({ pair }) => pair) }),
      signal: controller.signal,
      onEvents: (events) => {
        inbox.take(events);
      },
      onClosed: (reason) => {
        if (session.key && session.world && this.opened.get(session.key) === session.world) {
          this.close(session.key, reason);
        }
      },
    }).catch(() => ({ status: "unavailable" as const }));
    this.pending.delete(controller);
    if (controller.signal.aborted) {
      if (outcome.status === "opened") {
        outcome.connection.dispose();
      }
      return { failure: "unavailable" };
    }
    if (outcome.status !== "opened") {
      return this.refuse(target, outcome.status);
    }
    const { formatId, schemaVersion } = outcome;
    const provider = selected(outcome, known);
    if (!provider) {
      outcome.connection.dispose();
      return this.refuse(target, "unsupported");
    }
    session.key = outcome.target;
    session.world = this.accept(outcome, inbox, provider);
    this.changed();
    return { target: outcome.target, formatId, schemaVersion };
  }

  private refuse(target: string | undefined, failure: MountFailure) {
    if (target !== undefined && this.opened.get(target) === "opening") {
      this.opened.set(target, failure);
    }
    this.changed();
    return { failure };
  }

  private accept(
    outcome: Extract<MountOutcome, { status: "opened" }>,
    inbox: Inbox,
    provider: Provider,
  ) {
    const current = this.opened.get(outcome.target);
    if (current instanceof ShellLiveWorld) {
      outcome.connection.dispose();
      return undefined;
    }
    const world = new ShellLiveWorld(outcome.connection, provider);
    inbox.deliverTo((events) => {
      world.receive(events);
    });
    world.subscribe(({ from }) => {
      if (from === "elsewhere") {
        this.changed();
      }
    });
    this.opened.set(outcome.target, world);
    return world;
  }

  private close(target: string, reason: MountFailure): void {
    const found = this.opened.get(target);
    if (found instanceof ShellLiveWorld) {
      found.dispose();
    }
    this.opened.set(target, reason);
    this.changed();
  }
}

function byTarget(targets: Iterable<string | MountReference>) {
  const next = new Map<string, MountFormat>();
  for (const entry of targets) {
    const { target, formatId, schemaVersion } =
      typeof entry === "string" ? { target: entry, ...boards.pair } : entry;
    next.set(target, { formatId, schemaVersion });
  }
  return next;
}
