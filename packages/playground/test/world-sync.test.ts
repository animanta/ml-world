import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { applyWorldChanges, openWorldSource, worldToJson } from "@canvas-ir/world-document";
import { syncWorld } from "../src/world/world-sync";

function opened(source: string): Table {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join("\n"));
  }
  return result.value;
}

function synced(from: Table, to: Table) {
  const builder = new ChangeBuilder(from, { replica: "t", seq: 1 });
  syncWorld(builder, to);
  return { table: applyWorldChanges(from, builder.changes), changes: builder.changes.length };
}

function content(table: Table) {
  const { root } = worldToJson(table);
  return { props: root.props, content: root.content };
}

const CREATED =
  '<world id="new-world" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>';

const BOARD =
  '<world id="playground-board" version="3" space="2d" units="px" y="down">' +
  '<entity id="a" kind="note" position.x="1" position.y="2" />' +
  '<entity id="b" kind="note" position.x="3" position.y="4"><entity id="b/c" kind="note" position.x="0" position.y="0" /></entity>' +
  "</world>";

test("a created World becomes the board, keeping its own root ID", () => {
  const { table } = synced(opened(CREATED), opened(BOARD));
  expect(content(table)).toEqual(content(opened(BOARD)));
  expect(worldToJson(table).root.id).toBe("new-world");
});

test("only what changed is written", () => {
  const board = opened(BOARD);
  expect(synced(board, opened(BOARD)).changes).toBe(0);
  const moved = opened(BOARD.replace('position.x="3"', 'position.x="30"'));
  const result = synced(board, moved);
  expect(content(result.table)).toEqual(content(moved));
  expect(result.changes).toBe(1);
});

test("elements that are gone are removed and new ones are added", () => {
  const next = opened(
    BOARD.replace('<entity id="a" kind="note" position.x="1" position.y="2" />', "").replace(
      "</world>",
      '<entity id="d" kind="note" position.x="5" position.y="6" /></world>',
    ),
  );
  const { table } = synced(opened(BOARD), next);
  expect(content(table)).toEqual(content(next));
});

const MOUNT =
  '<component id="pin" name="canvas-ir.world-mount" declaration="1.1.0" />' +
  '<document id="ref" format="canvas-ir.world" target="child" />' +
  '<entity id="panel" component="pin" kind="board" document="ref" position.x="10" position.y="20">' +
  '<entity id="panel~item" kind="placement" position.x="40" position.y="10"><script type="application/json">{"parameters":{"item":"item"}}</script></entity></entity>';

test("queued desk saves preserve live mounts and placements without resurrecting removed mounts", () => {
  const live = opened(BOARD.replace("</world>", MOUNT + "</world>"));
  const plain = opened(BOARD);
  const builder = new ChangeBuilder(live, { replica: "desk", seq: 1 });
  const moved = BOARD.replace('position.x="3"', 'position.x="55"');
  syncWorld(builder, opened(moved), { keepMounts: true });
  expect(content(applyWorldChanges(live, builder.changes))).toEqual(
    content(opened(moved.replace("</world>", MOUNT + "</world>"))),
  );
  const after = new ChangeBuilder(plain, { replica: "desk", seq: 2 });
  syncWorld(after, live, { keepMounts: true });
  expect(after.changes).toHaveLength(0);
});
