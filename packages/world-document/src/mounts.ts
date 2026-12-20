// Mounts: an entity that shows another document as a live space inside the
// World. The mount entity pins the element that draws that document's format
// (`component`) and names the reference (`document`). The other document keeps
// its own content, history and permissions; the World keeps only where the
// space is and, for items pulled out of it, where each one now stands.
import type { IRDocument } from "canvas-ir";
import { DiagnosticError } from "ml-collab-codec";
import type { ChangeBuilder, JsonObject, Table } from "ml-collab-codec";
import type { ComponentDeclaration } from "./components";
import type {
  WorldComponent,
  WorldDocumentRef,
  WorldEntity,
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
} from "./model";
import { insertEntity, removeEntity, turnEntity } from "./entity-edits";

/** The kind of a mount's child entity that places one of the mounted document's items. */
export const PLACEMENT_KIND = "placement";

/** How a host runs an element: edited by people, shown without editing, or drawn into video frames. */
export type ElementMode = "edit" | "present" | "render";

/** Where an item sits, in its mount's frame. */
export interface ElementFrame {
  readonly position: WorldPosition;
  readonly rotation?: WorldRotation;
}

/**
 * One item of a mounted document that the host can hit, select and drag with
 * its own gestures: a note, an instrument, a card. `move` says what the
 * element lets the host do with it: `free` items may also leave the space,
 * `within` items move only inside it, `fixed` items do not move.
 */
export interface ElementNode extends ElementFrame {
  readonly id: string;
  readonly label?: string;
  /** Half its size along each axis, around `position`. */
  readonly extent: WorldPosition;
  readonly move: "free" | "within" | "fixed";
  readonly parent?: string;
}

/** What the host asks of a mounted element after a gesture, or on a person's or agent's behalf. */
export type ElementEdit =
  | { readonly type: "move"; readonly node: string; readonly to: ElementFrame }
  | { readonly type: "action"; readonly name: string; readonly params?: JsonObject };

export type EditOutcome = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Where the host's playback stands. The host owns time: an element reads it
 * from here and never from a wall clock, so the same time always draws the
 * same picture.
 */
export interface ElementTime {
  /** Seconds from the start of playback. */
  readonly seconds: number;
  /** How fast time runs while playing: 1 is real time. */
  readonly rate: number;
  readonly playing: boolean;
}

/** Time for a host that does not play: the start, stopped. */
export const STILL: ElementTime = { seconds: 0, rate: 1, playing: false };

/**
 * What an element draws of its space, as Canvas IR. A 2D host composites it;
 * a 3D or AR host rasterizes it onto a surface. Drawings use the space's
 * units with the origin at the space's centre and y pointing down, as Canvas
 * IR does: a point (x, y) in a drawing is (x, -y) in the mount's frame.
 */
export interface ElementPicture {
  /** The space and every item not drawn in `nodes`. */
  readonly space?: IRDocument;
  /**
   * Items drawn on their own, by node ID, each with its origin at the node's
   * position and unturned. The host moves and turns them with the node, so a
   * drag shows at once and a placed item is drawn where the World put it.
   */
  readonly nodes?: ReadonlyMap<string, IRDocument>;
}

/** A 3D model a host may show for a `free` item, such as an instrument standing in a room. */
export interface ElementModel {
  readonly node: string;
  /** Where the host loads it from, resolved like a World resource. */
  readonly uri: string;
  /** Such as `model/gltf-binary`. */
  readonly mediaType: string;
  /** How many of the mount's units one of the model's units is; 1 when left out. */
  readonly scale?: number;
}

/** A hit area in a drawing. Host links use its stable ID, never the displayed text. */
export interface ElementAnchor extends ElementNode {
  readonly activate?: () => void;
  readonly follow?: string;
  readonly offer?: { readonly parameters: JsonObject; readonly extent: WorldPosition };
  readonly open?: { readonly parameters: JsonObject; readonly extent: WorldPosition };
}

/** A mounted element: the items the host may handle, and its own edits to its own document. */
export interface MountedElement {
  /** Half the size of its space along each axis, around the mount's origin. */
  space(): WorldPosition;
  nodes(): readonly ElementNode[];
  anchors?(): readonly ElementAnchor[];
  focusAnchor?(id: string): boolean;
  edit(edit: ElementEdit): EditOutcome;
  /**
   * Draws the space at `time`. In render mode the same document and time
   * must give the same picture. Without it, hosts draw each node as its box
   * and label.
   */
  draw?(time: ElementTime): ElementPicture;
  /** Models for `free` items, for hosts that draw in 3D. */
  models?(): readonly ElementModel[];
  dispose(): void;
}

/**
 * One change to a mounted document: made here (through this document's
 * `edit`) or by anyone else who has it open. `refused` says that an edit made
 * here and already applied was turned down by the document's authority and
 * taken back; the table now stands without it.
 */
export interface LiveChange {
  readonly from: "here" | "elsewhere";
  readonly refused?: string;
}

/**
 * A mounted document, open live through the host under the viewer's own
 * grants. The element reads it, writes it in its own transactions, and hears
 * changes from anyone else who has it open. No transaction spans it and the
 * World.
 *
 * `edit` is optimistic and synchronous on every host: it applies the write
 * to `table()` at once and returns, and the host sends it to the document's
 * authority afterwards, rebasing it over changes from elsewhere. `{ ok: true }`
 * means applied here. If the authority later refuses it, the host takes it
 * back and calls `subscribe` listeners with `refused`. An element therefore
 * never queues its own edits; it reads `table()` again whenever it hears a
 * change.
 */
export interface LiveDocument {
  readonly format: string;
  readonly formatVersion: string;
  readonly writable: boolean;
  table(): Table;
  /** Applies one transaction here at once; refused when the viewer may not write or the document rejects it. */
  edit(write: (builder: ChangeBuilder) => void): EditOutcome;
  /** Calls `listener` after each change, from this viewer or anyone else; returns a function that stops it. */
  subscribe(listener: (change: LiveChange) => void): () => void;
}

/** What a host gives an element it mounts. */
export interface MountContext {
  readonly document: LiveDocument;
  readonly mode: ElementMode;
  /** The mount's own parameters, such as which view of the document to show. */
  readonly parameters: JsonObject;
  /** Where the host's playback stands now; `STILL` on a host that does not play. */
  time(): ElementTime;
  /** Called by the element when its nodes or picture changed, so the host redraws and re-hits them. */
  changed(): void;
}

/**
 * An installable element: the declaration a World pins, the document formats
 * it mounts, the modes it supports, and the code that mounts one.
 */
export interface ElementPackage {
  readonly declaration: ComponentDeclaration;
  readonly formats: readonly string[];
  readonly modes: readonly ElementMode[];
  mount(context: MountContext): MountedElement;
}

/** A placement override: an item of the mounted document placed by this World. */
export interface ItemPlacement extends ItemFrame {
  readonly entityId: string;
}

/** An item and where it stands. */
export interface ItemFrame extends ElementFrame {
  readonly item: string;
}

/** A mount as the World saves it. */
export interface Mount {
  readonly entity: WorldEntity;
  readonly element: WorldComponent;
  readonly ref: WorldDocumentRef;
  /** Placement overrides, by the item they place. */
  readonly placements: ReadonlyMap<string, ItemPlacement>;
}

function itemOf(entity: WorldEntity): string | undefined {
  const item = entity.parameters?.item;
  return entity.kind === PLACEMENT_KIND && typeof item === "string" ? item : undefined;
}

function placementsOf(world: WorldSnapshot, mountId: string): Map<string, ItemPlacement> {
  const placements = new Map<string, ItemPlacement>();
  for (const child of world.entities.values()) {
    const item = child.parentId === mountId ? itemOf(child) : undefined;
    if (item !== undefined) {
      const { rotation } = child;
      placements.set(item, {
        entityId: child.id,
        item,
        position: child.position,
        ...(rotation === undefined ? {} : { rotation }),
      });
    }
  }
  return placements;
}

/** Every mount in a World: entities that pin an element and name a document reference. */
export function mountsOf(world: WorldSnapshot): Map<string, Mount> {
  const mounts = new Map<string, Mount>();
  for (const entity of world.entities.values()) {
    const element =
      entity.componentId === undefined ? undefined : world.components.get(entity.componentId);
    const ref =
      entity.documentId === undefined ? undefined : world.documents.get(entity.documentId);
    if (element && ref) {
      mounts.set(entity.id, { entity, element, ref, placements: placementsOf(world, entity.id) });
    }
  }
  return mounts;
}

/**
 * Where the host draws each item: the element's own frame, or this World's
 * placement when it has one for that item. Placements of items the document no
 * longer has are left out.
 */
export function placedNodes(
  nodes: readonly ElementNode[],
  placements: ReadonlyMap<string, ItemPlacement>,
): ElementNode[] {
  return nodes.map((node) => {
    const placed = placements.get(node.id);
    if (!placed) {
      return node;
    }
    const { rotation } = placed;
    return { ...node, position: placed.position, ...(rotation === undefined ? {} : { rotation }) };
  });
}

/** Whether a frame lies inside a mounted space of half-size `extent` around its origin. */
export function insideSpace(frame: ElementFrame, extent: WorldPosition): boolean {
  const { x, y, z = 0 } = frame.position;
  return Math.abs(x) <= extent.x && Math.abs(y) <= extent.y && Math.abs(z) <= (extent.z ?? 0);
}

function refuse(path: string, message: string): never {
  throw new DiagnosticError([{ code: "invalidValue", path, message }]);
}

function placementId(mountId: string, item: string): string {
  return `${mountId}~${item}`;
}

/**
 * Saves in the World where one item of a mounted document stands, such as an
 * instrument carried out of its stage into the room. The item still belongs
 * to the mounted document; only this World's view of its place changes.
 */
export function placeItem(builder: ChangeBuilder, mount: Mount, frame: ItemFrame): void {
  const { item } = frame;
  if (!item) {
    refuse("item", "An item ID is needed");
  }
  const existing = mount.placements.get(item);
  if (existing) {
    builder.set(existing.entityId, "position", { ...frame.position });
    turnEntity(builder, existing.entityId, frame.rotation);
    return;
  }
  insertEntity(
    builder,
    {
      id: placementId(mount.entity.id, item),
      kind: PLACEMENT_KIND,
      position: frame.position,
      parameters: { item },
      ...(frame.rotation === undefined ? {} : { rotation: frame.rotation }),
    },
    mount.entity.id,
  );
}

/** Puts an item back where its own document places it. */
export function releaseItem(builder: ChangeBuilder, mount: Mount, item: string): void {
  const existing = mount.placements.get(item);
  if (existing) {
    removeEntity(builder, existing.entityId);
  }
}

/**
 * Route a host gesture that moved one item. Inside the space, the element
 * saves the move in its own document and any World placement is cleared.
 * Outside it, a `free` item gets a World placement; others are refused.
 */
export function moveItem(
  builder: ChangeBuilder,
  { mount, element }: { readonly mount: Mount; readonly element: MountedElement },
  move: { readonly node: ElementNode; readonly to: ElementFrame },
): EditOutcome {
  const { node, to } = move;
  if (node.move === "fixed") {
    return { ok: false, reason: `${node.id} does not move` };
  }
  if (!insideSpace(to, element.space())) {
    if (node.move !== "free") {
      return { ok: false, reason: `${node.id} stays inside its space` };
    }
    placeItem(builder, mount, { ...to, item: node.id });
    return { ok: true };
  }
  const outcome = element.edit({ type: "move", node: node.id, to });
  if (outcome.ok) {
    releaseItem(builder, mount, node.id);
  }
  return outcome;
}
