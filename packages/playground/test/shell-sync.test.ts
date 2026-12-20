import type { SavedPreview } from "../src/world/shell-sdk";
import { WorldOpening } from "../src/world/shell-opening";
import { savedPreview } from "../src/world/shell-preview";
import { expect, test } from "bun:test";
import {
  Authority,
  captureBootstrap,
  createAllocator,
  defineDocumentSchema,
  parseDocument,
  toTable,
} from "ml-collab-codec";
import type { ServerEvent } from "ml-collab-codec";
import { ShellWorldAuthoring, shellWorldDefinition } from "../src/world/shell-authoring";
import { ShellBoard } from "../src/world/shell-board";
import { BOARD_KEY } from "../src/world/board-storage";

function source(left: number, right: number, extra = "") {
  return `<world id="board" version="5.1" space="2d"><entity id="left" kind="note" position.x="${String(left)}" position.y="0" /><entity id="right" kind="note" position.x="${String(right)}" position.y="0" />${extra}</world>`;
}

function session(initial = source(1, 2)) {
  const parsed = parseDocument(initial, defineDocumentSchema(shellWorldDefinition));
  if (!parsed.ok) {
    throw new Error("Bad fixture");
  }
  const store = Authority.create("board", "epoch", toTable(parsed.value, createAllocator()));
  const { id, version } = shellWorldDefinition;
  const sent: ServerEvent[][] = [];
  function join(replica: string, writable = true) {
    const authoring = new ShellWorldAuthoring({
      bootstrap: {
        document: captureBootstrap(store, { id, version }),
        actor: "writer",
        replica,
        writable,
      },
      submit(request) {
        const decision = store.submit(request, { actor: "writer" });
        if (decision.kind !== "decided") {
          throw new Error(decision.reason);
        }
        const events = [...(store.transitionsSince(request.baseRevision) ?? [])];
        sent.push(events);
        return Promise.resolve([...events, decision.receipt]);
      },
    });
    const board = new ShellBoard(authoring, (problem) => {
      throw new Error(problem);
    });
    expect(board.getItem(BOARD_KEY)).toContain('version="5.1"');
    return { authoring, board };
  }
  return { join, sent };
}

test("a second window receives a saved edit without reopening or echoing it", async () => {
  const { join, sent } = session();
  const writer = join("first");
  const reader = join("second", false);
  let updates = 0;
  reader.authoring.changed = () => {
    updates += 1;
  };
  writer.board.setItem(BOARD_KEY, source(9, 2));
  await writer.board.flush();
  reader.authoring.receive(sent[0] ?? []);
  expect(updates).toBe(1);
  const shown: string[] = [];
  const show = (value: string) => {
    shown.push(value);
    return Promise.resolve();
  };
  await reader.board.refresh(show);
  await reader.board.refresh(show);
  expect(shown).toHaveLength(1);
  expect(shown[0]).toContain('"x":9');
  expect(sent).toHaveLength(1);
});

test("a stale board saving a drag keeps a concurrent move and addition", async () => {
  const { join, sent } = session();
  const first = join("first");
  const second = join("second");
  first.board.setItem(
    BOARD_KEY,
    source(15, 2, '<entity id="third" kind="note" position.x="0" position.y="0" />'),
  );
  await first.board.flush();
  second.authoring.receive(sent[0] ?? []);
  second.board.setItem(BOARD_KEY, source(1, 18));
  await second.board.flush();
  first.authoring.receive(sent[1] ?? []);
  for (const { authoring } of [first, second, join("fresh")]) {
    expect(authoring.world.entities.get("left")?.position.x).toBe(15);
    expect(authoring.world.entities.get("right")?.position.x).toBe(18);
    expect(authoring.world.entities.has("third")).toBe(true);
  }
});

test("a queued local save retains a remote move delivered with the first receipt", async () => {
  const { join, sent } = session();
  const first = join("first");
  const second = join("second");
  first.board.setItem(BOARD_KEY, source(15, 2));
  await first.board.flush();
  second.board.setItem(BOARD_KEY, source(1, 8));
  second.board.setItem(BOARD_KEY, source(1, 9));
  await second.board.flush();
  const fresh = join("fresh");
  expect(sent).toHaveLength(3);
  expect(fresh.authoring.world.entities.get("left")?.position.x).toBe(15);
  expect(fresh.authoring.world.entities.get("right")?.position.x).toBe(9);
});

function painting(parameters: object) {
  return source(
    1,
    2,
    `<entity id="panel" kind="note" position.x="0" position.y="0"><script type="application/json">${JSON.stringify({ parameters })}</script></entity>`,
  );
}

const raster = { a: "raster", b: "raster" };

const vector = { a: "vector", b: "vector" };

async function staleSave(original: string, remote: string, local: string) {
  const { join, sent } = session(original);
  const first = join("first");
  const second = join("second");
  first.board.setItem(BOARD_KEY, remote);
  await first.board.flush();
  second.authoring.receive(sent[0] ?? []);
  second.board.setItem(BOARD_KEY, local);
  await second.board.flush();
  first.authoring.receive(sent[1] ?? []);
  const fresh = join("fresh").authoring.world.entities.get("panel");
  for (const { authoring } of [first, second]) {
    expect(authoring.world.entities.get("panel") ?? null).toEqual(fresh ?? null);
  }
  return fresh;
}

for (const [first, second] of [
  ["a", "b"],
  ["b", "a"],
] as const) {
  test(`stale painting saves keep both fills after reopening (${first} then ${second})`, async () => {
    const panel = await staleSave(
      painting({ fills: raster }),
      painting({ fills: { ...raster, [first]: "vector" } }),
      painting({ fills: { ...raster, [second]: "vector" } }),
    );
    expect(panel?.parameters).toEqual({ fills: vector });
  });
}

test("queued painting edits retain the other fill delivered with the receipt", async () => {
  const { join } = session(painting({ fills: raster }));
  const first = join("first");
  const second = join("second");
  first.board.setItem(BOARD_KEY, painting({ fills: { ...raster, a: "vector" } }));
  await first.board.flush();
  second.board.setItem(BOARD_KEY, painting({ fills: { ...raster, b: "draft" } }));
  second.board.setItem(BOARD_KEY, painting({ fills: { ...raster, b: "vector" } }));
  await second.board.flush();
  expect(join("fresh").authoring.world.entities.get("panel")?.parameters).toEqual({
    fills: vector,
  });
});

test("nested additions and deletions merge while later writes win on one field or array", async () => {
  const panel = await staleSave(
    painting({ fills: raster, layers: [1, 2], label: "old" }),
    painting({ fills: { b: "raster", c: true }, layers: [3, 2], label: "remote" }),
    painting({ fills: { a: "raster", d: true }, layers: [1, 4], label: "local" }),
  );
  expect(panel?.parameters).toEqual({
    fills: { c: true, d: true },
    layers: [1, 4],
    label: "local",
  });
});

test("a stale child edit cannot revive a deleted or replaced parent or a removed entity", async () => {
  const original = painting({ fills: raster, colors: raster });
  const local = painting({ fills: vector, colors: vector });
  const panel = await staleSave(original, painting({ colors: "flat" }), local);
  expect(panel?.parameters).toEqual({ colors: "flat" });
  expect(await staleSave(original, source(1, 2), local)).toBeUndefined();
});

test("a shot can use the confirmed revision as soon as a local edit settles", async () => {
  const { authoring } = session().join("director");
  const saving = authoring.save({ kind: "entity", id: "left", position: { x: 12, y: 0 } });
  expect(() => authoring.shotSource).toThrow("finish saving");
  await saving;
  expect(authoring.shotSource).toEqual({
    sourceId: "board",
    historyEpoch: "epoch",
    sourceRevision: "1",
  });
});

test("opening reports readiness once and previews only confirmed revisions", async () => {
  const { join } = session();
  const { authoring, board } = join("writer");
  const signals: string[] = [];
  const previews: SavedPreview[] = [];
  const opening = new WorldOpening({
    visible() {
      signals.push("visible");
    },
    interactive() {
      signals.push("interactive");
    },
    preview(value) {
      previews.push(value);
    },
    close() {
      signals.push("closed");
    },
  });
  opening.watch(authoring);
  opening.ready();
  opening.ready();
  expect(signals).toEqual(["visible", "interactive"]);
  const before = authoring.saved;
  board.setItem(BOARD_KEY, source(10, 2));
  expect(authoring.saved).toEqual(before);
  await board.flush();
  board.setItem(BOARD_KEY, source(20, 2));
  await board.flush();
  expect(previews).toHaveLength(0);
  await Bun.sleep(670);
  expect(previews).toEqual([{ revision: 2, description: "2D board with 2 notes." }]);
  board.setItem(BOARD_KEY, source(30, 2));
  await board.flush();
  opening.close();
  await Bun.sleep(670);
  expect(previews).toHaveLength(1);
  expect(signals).toEqual(["visible", "interactive", "closed"]);
});

test("saved previews omit private trees, relative placements, works and mounted content", () => {
  const extra =
    '<entity id="private" kind="note" owner="writer" position.x="0" position.y="0"><entity id="secret" kind="light" position.x="1" position.y="0"/></entity>' +
    '<entity id="offset" kind="icon" position.x="0" position.y="0"><script type="application/json">{"relativeTo":"private"}</script></entity>' +
    '<entity id="alias" kind="work" position.x="0" position.y="0"/>' +
    '<document id="ref" format="canvas-ir.world" target="child"/>' +
    '<entity id="mount" kind="board" document="ref" position.x="0" position.y="0"/>';
  const { authoring } = session(source(1, 2, extra)).join("writer");
  expect(savedPreview(authoring.world, 7)).toEqual({
    revision: 7,
    description: "2D board with 2 notes.",
  });
});
