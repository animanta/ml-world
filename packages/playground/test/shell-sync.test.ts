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
  return `<world id="board" version="3" space="2d"><entity id="left" kind="note" position.x="${String(left)}" position.y="0" /><entity id="right" kind="note" position.x="${String(right)}" position.y="0" />${extra}</world>`;
}

function session() {
  const parsed = parseDocument(source(1, 2), defineDocumentSchema(shellWorldDefinition));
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
    expect(board.getItem(BOARD_KEY)).toContain('version="3"');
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
