// Other Animanta documents mounted live in a 3D room: each World the room
// references by a `document` element is opened through Shell as its own live
// connection, with the viewer's own rights to it, and shown on its mount's
// panel. An edit through a mount (dragging a card on a board) is saved in
// that document; a card dragged off its board is placed by the room.
import {
  defineDocumentSchema,
  DiagnosticError,
  joinClient,
  SequenceAllocator,
} from "ml-collab-codec";
import type { ChangeBuilder, ServerEvent, Table } from "ml-collab-codec";
import { projectWorld, worldSchema } from "@canvas-ir/world-document";
import type {
  EditOutcome,
  LiveChange,
  LiveDocument,
  LiveDocumentSource,
} from "@canvas-ir/world-document";
import { shellWorldDefinition } from "./shell-authoring";
import type { WorldConnection } from "./shell-authoring";

/** Why Shell did not open, or stopped, a mounted document. */
export type MountFailure = "missing" | "forbidden" | "unavailable" | "unsupported";

/** What the room asks Shell for: a target it references, or none for Shell's picker. */
export interface MountRequest {
  readonly parentOrigin: string;
  readonly formatId: string;
  readonly schemaVersion: string;
  readonly target?: string;
  readonly onEvents: (events: unknown) => void;
  readonly onClosed?: (reason: MountFailure) => void;
}

export type MountOutcome =
  | {
      readonly status: "opened";
      readonly target: string;
      readonly connection: WorldConnection & { dispose(): void };
    }
  | { readonly status: MountFailure };

/** Shell's `mountDocument`, from the editor SDK. */
export type MountWorld = (request: MountRequest) => Promise<MountOutcome>;

/** Shell keeps at most this many documents mounted for one editor at a time. */
const MOUNT_LIMIT = 4;

const schema = defineDocumentSchema(shellWorldDefinition);

function applied(events: unknown): boolean {
  return (
    Array.isArray(events) &&
    (events as ServerEvent[]).some(
      (event) => event.type === "receipt" && event.outcome === "applied",
    )
  );
}

function failure(error: unknown): EditOutcome {
  if (error instanceof DiagnosticError || error instanceof Error) {
    return { ok: false, reason: error.message };
  }
  throw error;
}

/**
 * One World open live through Shell. An edit is applied at once and sent;
 * if Shell refuses it, the replica rolls it back and listeners hear why.
 */
class ShellLiveWorld implements LiveDocument {
  readonly format = worldSchema.id;

  readonly formatVersion = worldSchema.version;

  private readonly listeners = new Set<(change: LiveChange) => void>();

  private readonly replica: ReturnType<typeof joinClient>;

  constructor(private readonly connection: WorldConnection & { dispose(): void }) {
    const { bootstrap } = connection;
    this.replica = joinClient({
      bootstrap: bootstrap.document,
      actor: bootstrap.actor,
      schema,
      allocator: SequenceAllocator.ephemeral(bootstrap.replica),
    });
  }

  get writable(): boolean {
    return this.connection.bootstrap.writable;
  }

  table(): Table {
    return this.replica.getSnapshot().table;
  }

  edit(write: (builder: ChangeBuilder) => void): EditOutcome {
    if (!this.writable) {
      return { ok: false, reason: "This document is read-only for you" };
    }
    try {
      this.replica.transact((builder) => {
        write(builder);
        if (!projectWorld(builder.current()).ok) {
          throw new Error("The edit would leave an invalid World");
        }
      });
    } catch (error) {
      return failure(error);
    }
    const request = this.replica.nextRequest();
    this.tell({ from: "here" });
    if (request) {
      void this.connection.submit(request).then(
        (events) => {
          this.receive(events, "here");
          if (!applied(events)) {
            this.tell({ from: "here", refused: "Animanta did not save the change" });
          }
        },
        () => {
          this.tell({ from: "here", refused: "The change could not be sent" });
        },
      );
    }
    return { ok: true };
  }

  receive(events: unknown, from: LiveChange["from"] = "elsewhere"): void {
    if (!Array.isArray(events)) {
      return;
    }
    this.replica.receive(events as ServerEvent[]);
    if (from === "elsewhere") {
      this.tell({ from });
    }
  }

  subscribe(listener: (change: LiveChange) => void): () => void {
    const entry = (change: LiveChange) => {
      listener(change);
    };
    this.listeners.add(entry);
    return () => this.listeners.delete(entry);
  }

  dispose(): void {
    this.listeners.clear();
    this.connection.dispose();
  }

  private tell(change: LiveChange): void {
    for (const listener of this.listeners) {
      listener(change);
    }
  }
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
 * asked for once, in turn, since Shell opens one at a time.
 */
export class ShellDocuments implements LiveDocumentSource {
  private readonly opened = new Map<string, Opening>();

  private queue: Promise<unknown> = Promise.resolve();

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

  /** Whether the target has been asked for (opened, opening, or refused). */
  asked(target: string): boolean {
    return this.opened.has(target);
  }

  /** Asks Shell for each target not yet asked for, as far as Shell's limit allows. */
  request(targets: Iterable<string>): void {
    for (const target of targets) {
      if (this.opened.has(target)) {
        continue;
      }
      if (this.opened.size >= MOUNT_LIMIT) {
        this.opened.set(target, "unavailable");
        continue;
      }
      this.opened.set(target, "opening");
      this.queue = this.queue.then(() => this.connect(target));
    }
  }

  /** Lets the viewer choose a World in Shell's picker; resolves with its target, or why not. */
  choose(): Promise<{ target: string } | { failure: MountFailure }> {
    if (this.opened.size >= MOUNT_LIMIT) {
      return Promise.resolve({ failure: "unavailable" });
    }
    const chosen = this.queue.then(() => this.connect());
    this.queue = chosen;
    return chosen;
  }

  dispose(): void {
    for (const found of this.opened.values()) {
      if (found instanceof ShellLiveWorld) {
        found.dispose();
      }
    }
    this.opened.clear();
  }

  private async connect(target?: string): Promise<{ target: string } | { failure: MountFailure }> {
    const inbox = new Inbox();
    const outcome = await this.mount({
      parentOrigin: this.parentOrigin,
      formatId: shellWorldDefinition.id,
      schemaVersion: shellWorldDefinition.version,
      ...(target === undefined ? {} : { target }),
      onEvents: (events) => {
        inbox.take(events);
      },
      onClosed: (reason) => {
        if (outcome.status === "opened") {
          this.close(outcome.target, reason);
        }
      },
    });
    if (outcome.status !== "opened") {
      if (target !== undefined) {
        this.opened.set(target, outcome.status);
        this.changed();
      }
      return { failure: outcome.status };
    }
    const world = new ShellLiveWorld(outcome.connection);
    inbox.deliverTo((events) => {
      world.receive(events);
    });
    world.subscribe(({ from }) => {
      if (from === "elsewhere") {
        this.changed();
      }
    });
    this.opened.set(outcome.target, world);
    this.changed();
    return { target: outcome.target };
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
