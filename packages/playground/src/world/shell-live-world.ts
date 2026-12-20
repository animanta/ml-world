import { DiagnosticError, joinClient, SequenceAllocator } from "ml-collab-codec";
import type { ChangeBuilder, ServerEvent, Table } from "ml-collab-codec";
import { projectWorld, snapshotDocument } from "@canvas-ir/world-document";
import type { EditOutcome, LiveChange, LiveDocument } from "@canvas-ir/world-document";
import { isBoard } from "./shell-formats";
import type { Provider } from "./shell-formats";
import type { WorldConnection } from "./shell-authoring";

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
export class ShellLiveWorld implements LiveDocument {
  get format() {
    return this.provider.format;
  }

  get formatVersion() {
    return this.provider.pair.schemaVersion;
  }

  private closed = false;

  private readonly listeners = new Set<(change: LiveChange) => void>();

  private readonly replica: ReturnType<typeof joinClient>;

  constructor(
    private readonly connection: WorldConnection & { dispose(): void },
    private readonly provider: Provider,
  ) {
    const { bootstrap } = connection;
    this.replica = joinClient({
      bootstrap: bootstrap.document,
      actor: bootstrap.actor,
      schema: this.provider.schema,
      allocator: SequenceAllocator.ephemeral(bootstrap.replica),
    });
  }

  get writable(): boolean {
    return !this.closed && this.connection.bootstrap.writable;
  }

  snapshot() {
    const { confirmed, revision, pending } = this.replica.state;
    if (this.closed || pending.length) {
      throw new Error("Wait for mounted documents to open and finish saving.");
    }
    const { historyEpoch } = this.replica.options;
    return {
      revision,
      historyEpoch,
      document: snapshotDocument(this, confirmed),
      verify: () => {
        const state = this.replica.state;
        if (this.closed || state.pending.length || state.revision !== revision) {
          throw new Error("Mounted document changed or closed. Render again.");
        }
      },
    };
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
        if (isBoard(this.provider) && !projectWorld(builder.current()).ok) {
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
    this.closed = true;
    this.listeners.clear();
    this.connection.dispose();
  }

  private tell(change: LiveChange): void {
    for (const listener of this.listeners) {
      listener(change);
    }
  }
}
