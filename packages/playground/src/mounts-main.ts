// The mounted-board page: a room World with a board World mounted on its table
// and on its wall, both open live in this page. Dropping a dragged card routes
// it with `moveItem`: inside the board it is saved in the board document; off
// the board it is placed by the room.
import {
  Playback,
  applyWorldChanges,
  ElementRegistry,
  mountsOf,
  moveItem,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import type { ElementMode, Mount, MountResult, WorldSnapshot } from "@canvas-ir/world-document";
import { LocalWorlds, worldMountElement } from "@canvas-ir/world-example/mount";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import type { MountDrop, ShownMount } from "./world/mount-layer";
import { RoomView } from "./world/room-view";

const BOARD = `<world id="board" version="4" space="2d" units="px" y="down">
  <entity id="idea" kind="note"><script type="application/json">{"position":{"x":-180,"y":-100},"parameters":{"width":140,"height":90}}</script></entity>
  <entity id="sketch" kind="drawing"><script type="application/json">{"position":{"x":60,"y":-90},"parameters":{"width":180,"height":110}}</script></entity>
  <entity id="chart" kind="chart"><script type="application/json">{"position":{"x":-60,"y":90},"parameters":{"width":160,"height":100}}</script></entity>
  <entity id="todo" kind="note"><script type="application/json">{"position":{"x":190,"y":100},"parameters":{"width":110,"height":80}}</script></entity>
</world>`;

const pin = (id: string, name: string) =>
  `<component id="${id}" name="${name}" declaration="1.0.0" implementation="1.0.0" />`;

const json = (value: unknown) =>
  `<script type="application/json">${JSON.stringify(value)}</script>`;

/** Face up on the table, its top away from the default camera. */
const FLAT = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };

/** Standing on the wall, facing into the room. */
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

const BOARD_SIZE = { width: 640, height: 400 };

const ROOM = `<world id="room" version="4" space="3d" units="m" y="up">
  ${pin("pin:mesh", "canvas-ir.mesh")}${pin("pin:light", "canvas-ir.light")}${pin("pin:mount", "canvas-ir.world-mount")}
  <document id="board-ref" format="canvas-ir.world" target="board" />
  <entity id="sky" kind="light" component="pin:light">${json({ position: { x: 0, y: 0, z: 0 }, parameters: { type: "ambient", color: "#ffffff", intensity: 0.7, ground: "#8c99ad", direction: { x: 0, y: 1, z: 0 } } })}</entity>
  <entity id="lamp" kind="light" component="pin:light">${json({ position: { x: 1, y: 3, z: -2 }, parameters: { type: "point", color: "#fff4e0", intensity: 0.6 } })}</entity>
  <entity id="table" kind="mesh" component="pin:mesh">${json({ position: { x: 0, y: 0.37, z: 0 }, parameters: { shape: "box", extent: { x: 1.2, y: 0.74, z: 0.8 }, color: "#8b5e3c" } })}</entity>
  <entity id="wall" kind="mesh" component="pin:mesh">${json({ position: { x: 0, y: 1.4, z: 1.6 }, parameters: { shape: "box", extent: { x: 3, y: 2.8, z: 0.05 }, color: "#cbd5e1" } })}</entity>
  <entity id="table-board" kind="board" component="pin:mount" document="board-ref">${json({ position: { x: 0, y: 0.75, z: 0 }, rotation: FLAT, parameters: { scale: 0.0015, ...BOARD_SIZE } })}</entity>
  <entity id="wall-board" kind="board" component="pin:mount" document="board-ref">${json({ position: { x: 0, y: 1.6, z: 1.55 }, rotation: UPRIGHT, parameters: { scale: 0.002, ...BOARD_SIZE } })}</entity>
</world>`;

function opened(source: string): Table {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join("; "));
  }
  return result.value;
}

function snapshot(table: Table): WorldSnapshot {
  const world = projectWorld(table);
  if (!world.ok) {
    throw new Error("The room does not project");
  }
  return world.value;
}

const status = document.getElementById("status") as HTMLElement;

const boardSource = document.getElementById("board-source") as HTMLElement;

const roomSource = document.getElementById("room-source") as HTMLElement;

const worlds = new LocalWorlds("page");
worlds.add("board", opened(BOARD));

const registry = new ElementRegistry();
registry.install(worldMountElement);

let room = opened(ROOM);

let seq = 0;

const view = new RoomView();
document.getElementById("view")?.append(view.element);

const layer = view.mounts((drop) => {
  dropped(drop);
});

const mounted = new Map<string, MountResult>();

// The page's playback, for mounts shown in present mode.
const playback = new Playback();

let mode: ElementMode = "edit";

const modeButton = document.getElementById("mode") as HTMLButtonElement;

const playButton = document.getElementById("play") as HTMLButtonElement;

function boardTable(): Table | undefined {
  const board = worlds.open("board");
  return typeof board === "string" ? undefined : board.table();
}

function render(): void {
  const world = snapshot(room);
  view.show(world, "");
  const shown: ShownMount[] = [];
  for (const [id, mount] of mountsOf(world)) {
    let result = mounted.get(id);
    if (!result) {
      result = registry.mount(mount, worlds, {
        mode,
        time: () => playback.time(),
        changed: render,
      });
      mounted.set(id, result);
    }
    shown.push(result.state === "mounted" ? { mount, element: result.element } : { mount });
  }
  layer.time = playback.time();
  layer.show(shown);
  const board = boardTable();
  boardSource.textContent = board ? worldToSource(board) : "";
  roomSource.textContent = worldToSource(room);
}

function dropped({ mountId, node, to }: MountDrop): void {
  const mount = mountsOf(snapshot(room)).get(mountId);
  const result = mounted.get(mountId);
  if (!mount || result?.state !== "mounted") {
    return;
  }
  seq += 1;
  const builder = new ChangeBuilder(room, { replica: "page", seq });
  const outcome = moveItem(builder, { mount, element: result.element }, { node, to });
  if (!outcome.ok) {
    status.textContent = `Not moved: ${outcome.reason}`;
    render();
    return;
  }
  const wasPlaced = mount.placements.has(node.id);
  room = applyWorldChanges(room, builder.changes);
  status.textContent = outcomeText(node.id, wasPlaced, mountsOf(snapshot(room)).get(mountId));
  render();
}

function outcomeText(id: string, wasPlaced: boolean, mount: Mount | undefined): string {
  if (mount?.placements.has(id)) {
    return `Placed in the room: ${id} stands off the board and is still the board's card.`;
  }
  return `Saved in the board: ${id} moved${wasPlaced ? " back onto the board" : ""}.`;
}

/** Mounts every element again in the new mode; presenting turns dragging off. */
function switchMode(): void {
  mode = mode === "edit" ? "present" : "edit";
  for (const result of mounted.values()) {
    if (result.state === "mounted") {
      result.element.dispose();
    }
  }
  mounted.clear();
  layer.editable = mode === "edit";
  modeButton.textContent = mode === "edit" ? "Present" : "Edit";
  playButton.hidden = mode === "edit";
  if (mode === "edit") {
    playback.pause();
    playButton.textContent = "Play";
  }
  status.textContent = mode === "edit" ? "Editing." : "Presenting: dragging is off.";
  render();
}

/** Redraws while playing, a few times a second, so elements that change with time move. */
function tick(): void {
  if (!playback.time().playing) {
    return;
  }
  render();
  status.textContent = `Presenting at ${playback.time().seconds.toFixed(1)} s.`;
  setTimeout(tick, 100);
}

modeButton.addEventListener("click", switchMode);

playButton.addEventListener("click", () => {
  if (playback.time().playing) {
    playback.pause();
    playButton.textContent = "Play";
    return;
  }
  playback.play();
  playButton.textContent = "Pause";
  tick();
});

render();
