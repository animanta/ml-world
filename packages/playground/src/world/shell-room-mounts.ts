// The boards a 3D room shows in Animanta: every mount in the room World is
// opened through Shell (ShellDocuments) and drawn by its element on the
// mount's panel. A writer can add a board: Shell's picker chooses the World,
// and the room saves a mount of it where the viewer is looking.
import {
  ElementRegistry,
  insertEntity,
  mountsOf,
  moveItem,
  pinComponent,
  projectWorld,
  worldSchema,
} from "@canvas-ir/world-document";
import type {
  Mount,
  MountResult,
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import { fitWorldMount, worldMountElement, worldMountV1 } from "@canvas-ir/world-example/mount";
import type { ChangeBuilder, JsonObject } from "ml-collab-codec";
import type { MountDrop, MountLayer, ShownMount } from "./mount-layer";
import type { RoomView } from "./room-view";
import type { ShellWorldAuthoring } from "./shell-authoring";
import type { MountFailure, ShellDocuments } from "./shell-mounts";

const PIN = "pin:world-mount";

/** How wide (or tall) a new board stands in the room, in meters. */
const BOARD_METERS = 1.6;

const REFUSALS: Record<MountFailure, string> = {
  missing: "There is no other World to put here yet.",
  forbidden: "That World was not shared with this room.",
  unsupported: "That World cannot be shown here.",
  unavailable: "Animanta could not open another board now (it shows up to four).",
};

function unused(world: WorldSnapshot, stem: string): string {
  let n = 1;
  const id = () => `${stem}-${String(n)}`;
  while (world.entities.has(id()) || world.documents.has(id())) {
    n += 1;
  }
  return id();
}

/** The room these mounts are in: its view, its World, and the documents Shell opens for it. */
export interface RoomParts {
  readonly view: RoomView;
  readonly authoring: ShellWorldAuthoring;
  readonly documents: ShellDocuments;
}

export class RoomMounts {
  private readonly registry = new ElementRegistry();

  private readonly mounted = new Map<string, MountResult>();

  private readonly layer: MountLayer;

  private readonly authoring: ShellWorldAuthoring;

  private readonly documents: ShellDocuments;

  constructor(
    { view, authoring, documents }: RoomParts,
    private readonly say: (message: string) => void,
    private readonly redraw: () => void,
  ) {
    this.authoring = authoring;
    this.documents = documents;
    this.registry.install(worldMountElement);
    this.layer = view.mounts((drop) => {
      this.dropped(drop);
    });
    this.layer.editable = authoring.writable;
  }

  /** Opens what the room mounts and draws each mount: its board when open, else an empty panel. */
  show(world: WorldSnapshot): void {
    const mounts = mountsOf(world);
    this.documents.request([...mounts.values()].map(({ ref }) => ref.target));
    this.release(mounts);
    const shown: ShownMount[] = [];
    for (const [id, mount] of mounts) {
      let result = this.mounted.get(id);
      if (result?.state !== "mounted") {
        result = this.registry.mount(mount, this.documents, {
          mode: "edit",
          changed: this.redraw,
        });
        this.mounted.set(id, result);
      }
      shown.push(result.state === "mounted" ? { mount, element: result.element } : { mount });
    }
    this.layer.show(shown);
  }

  /** Parameters that show all of the chosen World on a board of BOARD_METERS. */
  private fit(target: string): JsonObject {
    const opened = this.documents.open(target);
    const world = typeof opened === "string" ? undefined : projectWorld(opened.table());
    return world?.ok
      ? fitWorldMount(world.value, BOARD_METERS)
      : { width: 640, height: 400, scale: BOARD_METERS / 640 };
  }

  /** Lets go of mounts gone from the room, or whose document closed (rights changed, or Shell disconnected). */
  private release(mounts: ReadonlyMap<string, Mount>): void {
    for (const [id, result] of this.mounted) {
      const mount = mounts.get(id);
      const stale = !mount || typeof this.documents.open(mount.ref.target) === "string";
      if (stale && result.state === "mounted") {
        result.element.dispose();
        this.mounted.delete(id);
      }
    }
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
    const { world } = this.authoring;
    const ref = [...world.documents.values()].find(({ target }) => target === chosen.target)?.id;
    const write = (builder: ChangeBuilder) => {
      pinComponent(builder, PIN, worldMountV1);
      const document = ref ?? unused(world, "board-ref");
      if (!ref) {
        const root = builder.read("$root");
        builder.insertNode("$root", root?.children.length ?? 0, {
          tag: "document",
          id: document,
          props: { format: worldSchema.id, target: chosen.target },
        });
      }
      insertEntity(builder, {
        id: unused(world, "board"),
        kind: "board",
        component: PIN,
        document,
        position,
        rotation,
        parameters: this.fit(chosen.target),
      });
    };
    await this.authoring.edit(write);
    this.redraw();
    this.say("Board added. Drag its cards to move them on the board, or off it into the room.");
  }

  dispose(): void {
    for (const result of this.mounted.values()) {
      if (result.state === "mounted") {
        result.element.dispose();
      }
    }
    this.mounted.clear();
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
