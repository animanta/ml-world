import { expect, test } from "bun:test";
import { RecordingContext, Scene } from "canvas-ir";
import { Tools, drawingPackages } from "@canvas-ir/toolkit";
import type { ToolHost } from "@canvas-ir/toolkit";
import { stickerPackage } from "../src/world/stickers";
import { tabletopPackage } from "../src/world/tabletop";

function record(scene: () => Scene): ToolHost["commit"] {
  return (id, draw, meta = {}) => {
    const ctx = new RecordingContext();
    ctx.beginGroup({ id, meta });
    draw(ctx);
    ctx.endGroup();
    scene().replaceGroup(id, ctx.getDocument());
  };
}

function desk() {
  let scene = new Scene({ version: 1, ops: [] });
  const targets: (string | null)[] = [];
  const host: ToolHost = {
    scene: () => scene,
    pixel: () => 1,
    toWorld: (point) => point,
    snap: () => null,
    keyAt(point) {
      const id = scene.hitTest(point)[0]?.groups.at(-1);
      return id ? "board:" + id : null;
    },
    boxOf: () => null,
    connect(from, to) {
      targets.push(from.key, to.key);
    },
    commit: record(() => scene),
    recorder: {},
    stage: {} as HTMLElement,
    redraw() {},
    log() {},
  };
  const tools = new Tools(host, [...drawingPackages, stickerPackage, tabletopPackage]);
  function press(key: string, x: number, end = x) {
    tools.current = tools.shortcut(key) ?? "";
    expect(tools.down({ x, y: 0 }, false)).toBe(true);
    tools.move({ x: end, y: 0 }, false);
    tools.up();
  }
  function reopen() {
    scene = new Scene(structuredClone(scene.document));
    return scene.document.groups ?? [];
  }
  return { press, reopen, targets };
}

test("four packages share one toolbar and game pieces reject arrows at either end", () => {
  const { press, reopen, targets } = desk();
  press("s", 0);
  press("c", 100);
  press("i", 200);
  press("d", 300);
  const pieces = reopen();
  expect(pieces).toHaveLength(4);
  press("a", 0, 100);
  press("a", 200, 300);
  expect(targets).toEqual(["board:" + String(pieces[0]?.id), null, null, null]);
});

test("same-tool presses edit reopened pieces in place", () => {
  const { press, reopen } = desk();
  const play = () => {
    press("s", 0);
    press("c", 100);
    press("i", 200);
    press("d", 300);
  };
  play();
  const initial = reopen();
  play();
  const edited = reopen();
  expect(edited.map((group) => group.id)).toEqual(initial.map((group) => group.id));
  expect(edited.map((group) => group.meta?.value).slice(0, 3)).toEqual([1, 0, 1]);
  expect(edited[3]?.meta?.value).toBeGreaterThanOrEqual(1);
  expect(edited[3]?.meta?.value).toBeLessThanOrEqual(6);
});
