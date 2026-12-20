import { expect, test } from "bun:test";
import { serializeDocument } from "canvas-ir";
import type { IRDocument } from "canvas-ir";
import { AuthoringDocument } from "@canvas-ir/world-example/authoring";
import { WorldPreview } from "@canvas-ir/world-example/preview";
import {
  componentStatus,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import { BOARD_COMPONENTS } from "../src/world/board-components";
import {
  emptyLayout,
  openBoard,
  openBoardLayout,
  saveBoardLayout,
} from "../src/world/board-layout";
import { resolveDrawing } from "../src/world/board-source";

const fixture = await Bun.file(new URL("../fixtures/board-profile.world", import.meta.url)).text();

function unwrap<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) {
    throw new Error("Expected a valid World");
  }
  return result.value;
}

function drawing(layout: { drawings: IRDocument[] | null }, root: string): IRDocument {
  const found = layout.drawings?.find(({ groups }) => groups?.[0]?.id === root);
  if (!found) {
    throw new Error(`Missing drawing ${root}`);
  }
  return found;
}

test("the board reads its profile and reports what it keeps without showing", () => {
  const { layout, notes } = openBoard(fixture);
  expect(layout.content.Badge).toEqual({ x: 640, y: 80 });
  expect(layout.samples["sample:visits"]?.visits).toHaveLength(12);
  expect(layout.drawings?.map((item) => item.groups?.[0]?.id)).toEqual(["note", "ink", "link"]);
  expect(drawing(layout, "link").groups?.[0]?.meta?.connector).toMatchObject({
    from: { key: "board:note" },
    to: { key: "board:ink" },
  });
  expect(notes).toEqual([
    { id: "photo", tag: "resource", reason: "<resource> is not a board element" },
    { id: "photo-frame", tag: "entity", reason: 'kind "image" is not a board component' },
  ]);
  expect(saveBoardLayout(layout)).toBe(fixture);
});

test("drawings are World elements: one per group and operation, with stable IDs", () => {
  const world = unwrap(projectWorld(unwrap(openWorldSource(fixture))));
  expect(world).toMatchObject({ profile: "canvas-ir.board@2", units: "px", y: "down" });
  expect(world.entities.get("drawing:note")?.drawingId).toBe("drawing:note/ir");
  expect(fixture).toContain('<op id="ink/o0" kind="stroke" group="ink"');
  expect(world.resources.get("photo")).toBe("assets/missing-photo.png");
});

test("the World editor opens the board, moves by ID and the board follows", () => {
  const authoring = new AuthoringDocument(fixture);
  const preview = new WorldPreview(authoring.world);
  expect(preview.unsupported.map(({ id }) => id)).toContain("sample:visits");
  preview.dispose();
  authoring.move("sample:visits", { x: 300, y: 420 });
  authoring.move("drawing:note", { x: 40, y: -20 });
  const { layout, notes } = openBoard(authoring.exportSource());
  expect(layout.samples["sample:visits"]?.position).toEqual({ x: 300, y: 420 });
  const note = drawing(layout, "note");
  expect(note.ops[0]?.transform).toMatchObject({ e: 40, f: -20 });
  // The arrow holds its ends by key, so the board draws it again to the moved note.
  expect(drawing(layout, "link").groups?.[0]?.meta?.connector).toMatchObject({
    from: { key: "board:note" },
  });
  expect(notes).toHaveLength(2);
  // Saved by the board again, the offset is in the operations and the entity is back at the origin.
  const resaved = unwrap(projectWorld(unwrap(openWorldSource(saveBoardLayout(layout)))));
  expect(resaved.entities.get("drawing:note")?.position).toEqual({ x: 0, y: 0 });
  expect(resaved.entities.get("photo-frame")?.resourceId).toBe("photo");
});

test("a version 1 board file with a packed drawing and marker entities still opens", () => {
  const sketch: IRDocument = {
    version: 1,
    groups: [
      { id: "old", meta: { source: "drawn" } },
      { id: "part", parent: "old" },
    ],
    ops: [],
  };
  const entity = (id: string, kind: string, parameters: object) =>
    `<entity id="${id}" kind="${kind}"><script type="application/json">${JSON.stringify({ position: { x: 0, y: 0 }, parameters })}</script></entity>`;
  const source = `<world id="playground-board" version="1" space="2d">${[
    entity("inventory:playground-board", "inventory", { name: "playground-board" }),
    entity("removed:Star", "removed", { name: "Star" }),
    entity("drawings:playground-board", "drawings", { name: "playground-board" }),
    entity("drawing:old", "drawing", { name: "old", document: serializeDocument(sketch) }),
  ].join("")}</world>`;
  const { layout, notes } = openBoard(source);
  expect(notes).toEqual([]);
  expect(layout).toMatchObject({ inventory: true, removed: ["Star"], drawings: [sketch] });
  const upgraded = saveBoardLayout(layout);
  expect(upgraded).toContain('profile="canvas-ir.board@2"');
  expect(upgraded).not.toContain("serializeDocument");
  const reopened = openBoard(upgraded).layout;
  expect(reopened.drawings).toEqual([resolveDrawing(sketch)]);
  expect(reopened.drawings?.[0]?.groups?.[1]).toEqual({ id: "old/part", parent: "old" });
  expect(saveBoardLayout(reopened)).toBe(upgraded);
  expect(worldToSource(unwrap(openWorldSource(upgraded)))).toBe(upgraded);
  expect(emptyLayout().preserved).toBeUndefined();
});

test("opens another 2D World, keeping and reporting what the board does not read", () => {
  const source = `<world id="cinema" version="1" space="2d">
    <entity id="visitor" kind="person" position.x="1.6" position.y="2.6" />
    <entity id="content:Badge" kind="content" position.x="5" position.y="6">
      <script type="application/json">{"parameters":{"name":"Badge"}}</script>
    </entity>
  </world>`;
  const { layout, notes } = openBoard(source);
  expect(layout.content.Badge).toEqual({ x: 5, y: 6 });
  expect(notes).toEqual([
    { id: "visitor", tag: "entity", reason: 'kind "person" is not a board component' },
  ]);
  layout.content.Badge = { x: 50, y: 60 };
  const saved = openWorldSource(saveBoardLayout(layout));
  if (!saved.ok) {
    throw new Error("Expected a Codec world");
  }
  const world = projectWorld(saved.value);
  expect(world.ok && world.value.id).toBe("cinema");
  expect(world.ok && world.value.entities.get("visitor")?.position).toEqual({ x: 1.6, y: 2.6 });
  expect(world.ok && world.value.profile).toBe("canvas-ir.board@2");
  expect(() => openBoardLayout('<world id="other" version="2" space="3d" />')).toThrow(
    "Expected a 2D board",
  );
});

const legacyFixture = await Bun.file(
  new URL("../fixtures/board-profile-v1.world", import.meta.url),
).text();

test("a profile 1 board opens as the same layout and saves in profile 2", () => {
  const old = openBoard(legacyFixture);
  expect(old.layout).toEqual(openBoard(fixture).layout);
  expect(old.notes).toEqual(openBoard(fixture).notes);
  expect(saveBoardLayout(old.layout)).toBe(fixture);
});

test("kind names the component, every instance is pinned and connectors are links", () => {
  const world = unwrap(projectWorld(unwrap(openWorldSource(fixture))));
  const statuses = componentStatus(world, BOARD_COMPONENTS);
  const states = [...statuses.values()].map(({ state }) => state);
  expect(states).toEqual(["supported", "supported", "supported", "supported", "supported"]);
  expect(world.entities.get("content:Badge")).toMatchObject({ kind: "badge" });
  expect(world.entities.get("sample:visits")).toMatchObject({ kind: "d3-chart" });
  const link = world.entities.get("link:link");
  expect(link?.parameters ?? {}).toMatchObject({ from: { target: "note" }, to: { target: "ink" } });
  // The ends are World element IDs: the drawings' root groups.
  expect(world.drawings.get("drawing:note/ir")?.document.groups?.[0]?.id).toBe("note");
});

test("an instance pinned at a version the board cannot read is kept and reported", () => {
  const newer = fixture.replace(
    'id="pin:badge" name="canvas-ir.board.badge" declaration="1.0.0"',
    'id="pin:badge" name="canvas-ir.board.badge" declaration="2.0.0"',
  );
  const { layout, notes } = openBoard(newer);
  expect(layout.content.Badge).toBeUndefined();
  expect(notes).toContainEqual({
    id: "content:Badge",
    tag: "entity",
    reason: "canvas-ir.board.badge 2.0.0 was saved; installed 1.0.0 cannot read it",
  });
  const saved = saveBoardLayout(layout);
  expect(saved).toContain('declaration="2.0.0"');
  expect(openBoard(saved).layout).toEqual(layout);
});

function rootMeta(layout: { drawings: IRDocument[] | null }) {
  return drawing(layout, "link").groups?.[0]?.meta ?? {};
}

test("a link retains the exact interface and port on its drawing target", () => {
  const layout = openBoard(fixture).layout;
  const meta = rootMeta(layout);
  const connector = meta.connector as { from: object };
  const attachment = { name: "canvas-ir.connectable", version: "1.0.0", port: "jack" };
  connector.from = { key: "board:note", x: 1, y: 2, attachment };
  const source = saveBoardLayout(layout);
  const saved = unwrap(projectWorld(unwrap(openWorldSource(source))));
  expect(saved.entities.get("link:link")?.parameters?.from).toMatchObject({
    target: "note",
    attachment,
  });
  expect(rootMeta(openBoard(source).layout)).toEqual(meta);
});

test("a link to an icon, content or window names its element", () => {
  const layout = openBoard(fixture).layout;
  const meta = rootMeta(layout);
  const connector = meta.connector as { from: object; to: object };
  connector.from = { key: "icon:map", x: 1, y: 2 };
  connector.to = { key: "content:Text block", x: 3, y: 4 };
  const source = saveBoardLayout(layout);
  const saved = unwrap(projectWorld(unwrap(openWorldSource(source))));
  expect(saved.entities.get("link:link")?.parameters ?? {}).toMatchObject({
    from: { target: "icons:map" },
    to: { target: "content:Text%20block" },
  });
  expect(rootMeta(openBoard(source).layout)).toEqual(meta);
});

test("Y-up pixel anchors reflect across the origin without flipping local drawing geometry", () => {
  const editor = new AuthoringDocument(fixture.replace('y="down"', 'y="up"'));
  editor.move("drawing:note", { x: 40, y: 20 });
  editor.move("sample:visits", { x: 75, y: -50 });
  const layout = openBoardLayout(editor.exportSource());
  expect(drawing(layout, "note").ops[0]?.transform).toMatchObject({ a: 1, d: 1, e: 40, f: -20 });
  expect(layout.samples["sample:visits"]?.position).toEqual({ x: 75, y: 50 });
  layout.content.Badge = { x: 20, y: 80 };
  const saved = saveBoardLayout(layout);
  const scene = new AuthoringDocument(saved).world;
  expect(scene.y).toBe("up");
  expect(scene.entities.get("content:Badge")?.position).toEqual({ x: 20, y: -80 });
  expect(scene.entities.get("photo-frame")?.resourceId).toBe("photo");
  expect(scene.entities.get("link:link")?.parameters?.from).toMatchObject({ target: "note" });
  expect(drawing(openBoardLayout(saved), "note")).toEqual(drawing(layout, "note"));
  expect(() => openBoard(fixture.replace('units="px"', 'units="m"'))).toThrow("pixel units");
});

test("an unsupported rotation retains its pin and geometry when another instance is edited", () => {
  const source = fixture.replace(
    '"position":{"x":640',
    '"rotation":{"angle":0.7},"position":{"x":640',
  );
  const { layout, notes } = openBoard(source);
  expect(notes.map((note) => note.id)).toContain("content:Badge");
  expect(layout.content.Badge).toBeUndefined();
  layout.samples = {};
  const saved = new AuthoringDocument(saveBoardLayout(layout)).world;
  expect(saved.entities.get("content:Badge")?.rotation).toEqual({ angle: 0.7 });
  expect(saved.components.has("pin:badge")).toBe(true);
});

test("opaque subtrees keep nested pins and views retain the default camera", () => {
  const source = fixture
    .replace('space="2d"', 'space="2d" default-camera="lens"')
    .replace(
      '<entity id="content:Badge"',
      '<camera id="lens" target="content:Badge"><script type="application/json">{"position":{"x":5,"y":9}}</script></camera><view id="wide"/><entity id="parent" kind="foreign"><script type="application/json">{"position":{"x":1,"y":2}}</script><entity id="content:Badge"',
    )
    .replace('<entity id="sample:visits"', '</entity><entity id="sample:visits"');
  const saved = new AuthoringDocument(saveBoardLayout(openBoardLayout(source))).world;
  expect(saved.views.get("wide")?.cameraId).toBe("lens");
  expect(saved.entities.get("content:Badge")?.parentId).toBe("parent");
  expect(saved.components.has("pin:badge")).toBe(true);
});
