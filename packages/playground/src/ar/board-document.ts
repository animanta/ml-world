import {
  ElementRegistry,
  STILL,
  applyWorldChanges,
  mountsOf,
  moveItem,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import type { MountedElement } from "@canvas-ir/world-document";
import { LocalWorlds, fitWorldMount, worldMountElement } from "@canvas-ir/world-example/mount";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import type { MountDrop } from "../world/mount-layer";

function read(source: string) {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error("Invalid World");
  }
  return result.value;
}

function project(table: Table) {
  const world = projectWorld(table);
  if (!world.ok) {
    throw new Error("Invalid projection");
  }
  return world.value;
}

function tableSource(board: Table) {
  const parameters = fitWorldMount(project(board), 11);
  const rotation = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
  const position = { x: 0, y: 0.12, z: 2 };
  return `<world id="table" version="4" space="3d" units="m" y="up">
  <component id="pin:mount" name="canvas-ir.world-mount" declaration="1.1.0" implementation="1.1.0" />
  <document id="board-ref" format="canvas-ir.world" target="board" />
  <entity id="cards" kind="board" component="pin:mount" document="board-ref"><script type="application/json">${JSON.stringify({ position, rotation, parameters })}</script></entity>
</world>`;
}

function unpack(text: string) {
  if (!text.trimStart().startsWith("{")) {
    const board = read(text);
    return { board, room: read(tableSource(board)) };
  }
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object" || !("board" in data) || !("room" in data)) {
    throw new Error("Invalid table");
  }
  if (typeof data.board !== "string" || typeof data.room !== "string") {
    throw new Error("Invalid sources");
  }
  return { board: read(data.board), room: read(data.room) };
}

export class BoardDocument {
  private room: Table;

  private readonly worlds = new LocalWorlds("table");

  readonly element: MountedElement;

  private sequence = 0;

  constructor(text: string) {
    const { board, room } = unpack(text);
    this.room = room;
    if (project(board).space !== "2d" || project(room).space !== "3d") {
      throw new Error("Expected a 2D board and 3D table");
    }
    this.worlds.add("board", board);
    const registry = new ElementRegistry();
    registry.install(worldMountElement);
    const result = registry.mount(this.mount, this.worlds, {
      mode: "edit",
      time: () => STILL,
      changed: () => {},
    });
    if (result.state !== "mounted") {
      throw new Error("Cannot mount board");
    }
    this.element = result.element;
  }

  get mount() {
    const mount = mountsOf(project(this.room)).get("cards");
    if (!mount) {
      throw new Error("Missing table mount");
    }
    return mount;
  }

  move({ node, to }: MountDrop) {
    this.sequence += 1;
    const changes = new ChangeBuilder(this.room, { replica: "table", seq: this.sequence });
    const result = moveItem(changes, this, { node, to });
    if (!result.ok) {
      return "refused";
    }
    this.room = applyWorldChanges(this.room, changes.changes);
    return this.mount.placements.has(node.id) ? "table" : "board";
  }

  save() {
    const document = this.worlds.open("board");
    if (document === "missing") {
      throw new Error("Missing board");
    }
    return JSON.stringify({
      board: worldToSource(document.table()),
      room: worldToSource(this.room),
    });
  }
}
