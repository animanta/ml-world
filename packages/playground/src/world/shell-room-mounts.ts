import { singleSample } from "./sample-source";
import { sampleViews } from "./sample-view";
import { mountSources, mountFrames } from "./shot-mounts";
import { MountActions } from "./mount-actions";
import { panelWriter } from "./shell-panel";
import type { Rect } from "canvas-ir";
import { deskScale } from "./desk-transform";
import { deskFrame, deskExtent, measureView, placePanel } from "./mount-placement";
// Live boards on a 2D desk or in a 3D room share document access and edit routing.
// The host supplies the display layer and the size of a new panel.
import { ElementRegistry, mountsOf, moveItem, projectWorld } from "@canvas-ir/world-document";
import type {
  ElementPackage,
  Mount,
  MountResult,
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import { fitWorldMount } from "@canvas-ir/world-example/mount";
import { chooseView } from "./shell-views";
import { boards, isBoard, hosted, providers, providerFor } from "./shell-formats";
import type { JsonObject } from "ml-collab-codec";
import type { MountDrop, MountLayer, ShownMount } from "./mount-layer";

import type { ShellWorldAuthoring } from "./shell-authoring";
import type { MountFailure, MountReference, ShellDocuments } from "./shell-mounts";

type Surface = Pick<MountLayer, "show" | "editable">;

/** How wide (or tall) a new board stands in the room, in meters. */
const BOARD_METERS = 1.6;

const REFUSALS: Record<MountFailure, string> = {
  missing: "No matching document found.",
  forbidden: "No document added. Selection cancelled or access unavailable.",
  unsupported: "This document format is not supported here.",
  unavailable: "Animanta could not open another document now (it shows up to four).",
};

const problems = {
  missing: "Document missing",
  incompatible: "Incompatible element · read-only",
  unsupported: "Unsupported document · read-only",
  forbidden: "Document access not granted",
  unavailable: "Document unavailable",
};

function identity(mount: Mount) {
  return JSON.stringify([mount.ref, mount.element, mount.entity.parameters]);
}

function reference(mount: Mount) {
  const provider = providerFor(mount.ref, mount.element);
  if (!provider) {
    return [];
  }
  return [{ target: mount.ref.target, ...provider.pair }];
}

/** The room these mounts are in: its view, its World, and the documents Shell opens for it. */
export interface RoomParts {
  readonly view: {
    reveal?: (box: Rect) => void;
    width?: () => number;
    mounts(drop: (event: MountDrop) => void): Surface;
  };
  readonly prepare?: () => Promise<void>;
  readonly authoring: ShellWorldAuthoring;
  readonly documents: ShellDocuments;
}

export class RoomMounts {
  readonly actions = new MountActions();

  private readonly registry = new ElementRegistry();

  private readonly mounted = new Map<string, MountResult>();

  private readonly targets = new Map<string, string>();

  private readonly layer: Surface;

  private readonly viewIsDesk: boolean;

  private lastProblem = "";

  private readonly reveal: RoomParts["view"]["reveal"];

  private readonly width: () => number;

  private readonly prepare: RoomParts["prepare"];

  private readonly authoring: ShellWorldAuthoring;

  private readonly documents: ShellDocuments;

  constructor(
    { view, authoring, documents, prepare }: RoomParts,
    private readonly say: (message: string) => void,
    private readonly redraw: () => void,
  ) {
    this.reveal = view.reveal;
    this.prepare = prepare;
    this.viewIsDesk = !!view.width;
    this.width = view.width ?? (() => BOARD_METERS);
    this.authoring = authoring;
    this.documents = documents;
    for (const provider of providers) {
      for (const view of provider.elements) {
        this.registry.install(view);
      }
    }
    this.layer = view.mounts((drop) => {
      this.dropped(drop);
    });
    this.layer.editable = authoring.writable;
  }

  /** Opens what the room mounts and draws each mount: its board when open, else an empty panel. */
  show(world: WorldSnapshot): void {
    const mounts = mountsOf(world);
    this.documents.request([...mounts.values()].flatMap(reference));
    this.release(mounts);
    const shown: ShownMount[] = [];
    for (const [id, mount] of mounts) {
      if (!reference(mount).length) {
        shown.push({ mount, problem: "Element unavailable · read-only" });
        continue;
      }
      let result = this.mounted.get(id);
      if (result?.state !== "mounted") {
        result = this.registry.mount(mount, this.documents, {
          mode: "edit",
          changed: this.redraw,
        });
        this.targets.set(id, identity(mount));
        this.mounted.set(id, result);
      }
      shown.push(
        result.state === "mounted"
          ? { mount, element: result.element }
          : { mount, problem: problems[result.state] },
      );
    }
    this.layer.show(shown);
    this.actions.update(shown, this.documents);
    this.reportProblems(shown);
  }

  pins() {
    return mountSources(this.authoring.world, this.documents).map((source) => source.pin);
  }

  render() {
    return mountFrames(mountSources(this.authoring.world, this.documents), {
      registry: this.registry,
      layer: this.layer,
      restore: () => {
        this.show(this.authoring.world);
      },
    });
  }

  private reportProblems(shown: readonly ShownMount[]) {
    if (this.viewIsDesk) {
      return;
    }
    const problem = shown.find((item) => item.problem)?.problem ?? "";
    if (problem !== this.lastProblem) {
      this.lastProblem = problem;
      this.say(problem);
    }
  }

  /** Parameters that show all of the chosen World on a board in host units. */
  private fit(target: string): JsonObject {
    const longest = this.width();
    const opened = this.documents.open(target);
    const world = typeof opened === "string" ? undefined : projectWorld(opened.table());
    return world?.ok
      ? fitWorldMount(world.value, longest)
      : { width: 640, height: 400, scale: longest / 640 };
  }

  /** Lets go of mounts gone from the room, or whose document closed (rights changed, or Shell disconnected). */
  private release(mounts: ReadonlyMap<string, Mount>): void {
    for (const [id, result] of this.mounted) {
      const mount = mounts.get(id);
      const stale =
        !mount ||
        !reference(mount).length ||
        this.targets.get(id) !== identity(mount) ||
        typeof this.documents.open(mount.ref.target) === "string";
      if (!stale) {
        continue;
      }
      if (result.state === "mounted") {
        result.element.dispose();
      }
      this.mounted.delete(id);
      this.targets.delete(id);
    }
  }

  private choose(chosen: MountReference) {
    const provider = hosted(chosen);
    if (!provider || !isBoard(provider)) {
      return provider && chooseView(provider);
    }
    const document = this.documents.open(chosen.target);
    const name = typeof document !== "string" && singleSample(document.table());
    return name ? sampleViews.get(name) : provider.element;
  }

  /** Lets the viewer choose a World in Animanta and stands it in the room as a board. */
  async add({
    position,
    rotation,
  }: {
    position: WorldPosition;
    rotation: WorldRotation;
  }): Promise<void> {
    const chosen = await this.documents.choose();
    if ("failure" in chosen) {
      this.say(REFUSALS[chosen.failure]);
      return;
    }
    let view: ElementPackage | undefined;
    try {
      view = await this.choose(chosen);
      if (!view) {
        this.documents.releaseUnused(chosen.target);
        this.say("No view added.");
        return;
      }
      await this.prepare?.();
      await this.saveBoard(chosen, view, { position, rotation });
    } catch (error) {
      this.documents.releaseUnused(chosen.target);
      throw error;
    }
    this.redraw();
    this.say(
      view === boards.element
        ? "Board added. Drag its cards to move them on the board, or off it into the World."
        : "Document view added.",
    );
  }

  private occupied() {
    const desk = this.viewIsDesk;
    const fallback = desk ? { x: 110, y: 32 } : { x: 0.2, y: 0.15 };
    return [...mountsOf(this.authoring.world)].map(([id, mount]) => {
      const { entity } = mount;
      const result = this.mounted.get(id);
      const live = result?.state === "mounted" ? result.element.space() : undefined;
      const units = deskUnits(mount);
      const extent = desk && live ? deskExtent(live, units * deskScale(entity)) : live;
      return {
        position: entity.worldPosition,
        rotation: entity.worldRotation,
        extent: extent ?? entity.extent ?? fallback,
      };
    });
  }

  private parameters(provider: typeof boards, target: string) {
    return isBoard(provider) ? this.fit(target) : {};
  }

  private async saveBoard(
    chosen: MountReference,
    view: ElementPackage,
    placement: { position: WorldPosition; rotation: WorldRotation },
  ) {
    const { world } = this.authoring;
    const { target, schemaVersion } = chosen;
    const provider = hosted(chosen);
    if (!provider) {
      throw new Error("Unsupported document format");
    }
    const source = this.documents.open(target);
    if (typeof source === "string") {
      throw new Error(REFUSALS[source]);
    }
    const parameters =
      isBoard(provider) && view !== provider.element
        ? { width: this.width() }
        : this.parameters(provider, target);
    const size = measureView(view, source, parameters);
    const extent = this.viewIsDesk ? deskExtent(size, provider.deskUnitsPerMeter) : size;
    const others = this.occupied();
    const panel = { ...placement, extent };
    const position = placePanel(panel, others);
    const write = panelWriter(
      world,
      { provider, view, target, schemaVersion },
      { position, rotation: placement.rotation, extent, parameters },
    );
    await this.authoring.edit(write);
    if (position !== placement.position) {
      this.reveal?.(deskFrame(panel, position, others));
    }
  }

  dispose(): void {
    for (const result of this.mounted.values()) {
      if (result.state === "mounted") {
        result.element.dispose();
      }
    }
    this.mounted.clear();
    this.actions.dispose();
    this.documents.dispose();
  }

  private dropped({ mountId, node, to }: MountDrop): void {
    const mount = mountsOf(this.authoring.world).get(mountId);
    const result = this.mounted.get(mountId);
    if (!mount || result?.state !== "mounted") {
      return;
    }
    void this.authoring
      .edit((builder) => {
        const outcome = moveItem(builder, { mount, element: result.element }, { node, to });
        if (!outcome.ok) {
          throw new Error(outcome.reason);
        }
      })
      .catch((error: unknown) => {
        this.say(`Not moved: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(this.redraw);
  }
}

function deskUnits(mount: Mount) {
  return providerFor(mount.ref, mount.element)?.deskUnitsPerMeter ?? 1;
}
