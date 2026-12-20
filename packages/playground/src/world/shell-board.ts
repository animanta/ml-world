// The Playground board kept in the World document the Animanta editor is
// open on. The board reads its saved World from here and writes it back on
// every change; each write becomes only the changes since the last, saved in
// order, so a quick run of edits does not race. A World as Animanta creates
// it reads as no saved board, so the Playground starts with its own.
import { openWorldSource, worldToSource } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Table } from "ml-collab-codec";
import { BOARD_KEY } from "./board-storage";
import type { ShellWorldAuthoring } from "./shell-authoring";
import { syncWorld } from "./world-sync";

/** A board with nothing on it, which the Playground reads as a fresh start. */
const EMPTY_BOARD = '<world id="playground-board" version="5" space="2d" units="px" y="down" />';

/** Whether a World is still what Animanta creates: one placeholder table and nothing else. */
export function isUntouched(world: WorldSnapshot): boolean {
  const [only, ...rest] = world.entities.values();
  return (
    rest.length === 0 &&
    only?.id === "stage" &&
    only.kind === "table" &&
    world.space === "3d" &&
    world.documents.size + world.components.size + world.cameras.size === 0 &&
    only.componentId === undefined
  );
}

export class ShellBoard {
  /** The latest board waiting to be saved; saving takes the newest only. */
  private waiting: Table | undefined;

  private displayed: Table | undefined;

  private saving: Promise<void> | undefined;

  /** Set once the board hands the document over to the 3D room. */
  private stopped = false;

  constructor(
    private readonly authoring: ShellWorldAuthoring,
    private readonly report: (problem: string) => void,
  ) {}

  getItem(key: string): string | null {
    if (key === BOARD_KEY) {
      this.displayed = this.authoring.table;
    }
    const world = this.authoring.world;
    if (key !== BOARD_KEY || isUntouched(world)) {
      return null;
    }
    return worldToSource(this.authoring.table);
  }

  /** Advance the baseline only after the view has caught up. */
  async refresh(show: (source: string) => Promise<void>): Promise<void> {
    await this.saving;
    const current = this.authoring.table;
    if (this.stopped || this.displayed === current || isUntouched(this.authoring.world)) {
      return;
    }
    await show(worldToSource(current));
    this.displayed = current;
  }

  setItem(key: string, source: string): void {
    if (key !== BOARD_KEY || !this.authoring.writable || this.stopped) {
      return;
    }
    const opened = openWorldSource(source);
    if (!opened.ok) {
      this.report(opened.diagnostics.map(({ message }) => message).join("; "));
      return;
    }
    this.waiting = opened.value;
    if (!this.saving) {
      this.saving = this.save();
    }
  }

  /** Stops saving the board, which goes on running set aside. */
  stop(): void {
    this.stopped = true;
    this.waiting = undefined;
  }

  removeItem(key: string): void {
    this.setItem(key, EMPTY_BOARD);
  }

  async flush(): Promise<void> {
    await this.saving;
    if (this.stopped || isUntouched(this.authoring.world)) {
      throw new Error("Save the desk before adding a board.");
    }
  }

  private async save(): Promise<void> {
    while (this.waiting) {
      const target = this.waiting;
      this.waiting = undefined;
      const base = this.displayed;
      this.displayed = target;
      try {
        await this.authoring.edit((builder) => {
          syncWorld(builder, target, { keepMounts: true, ...(base ? { base } : {}) });
        });
      } catch (error) {
        this.report(error instanceof Error ? error.message : String(error));
      }
    }
    this.saving = undefined;
  }
}
