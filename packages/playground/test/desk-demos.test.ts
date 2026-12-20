import { expect, test } from "bun:test";
import { emptyLayout, saveBoardLayout, openBoardLayout } from "../src/world/board-layout";
import { rememberDemo, restoreDemos } from "../src/world/desk-demos";

test("open and closed demo windows retain their positions after a World round trip", () => {
  const layout = emptyLayout();
  layout.windows.table = { x: 750, y: -540 };
  let visible = true;
  const icons = new Map([
    [
      "table",
      {
        open: () => visible,
        show() {
          visible = true;
        },
        hide() {
          visible = false;
        },
      },
    ],
  ]);
  expect(rememberDemo(layout, icons, "table")).toBe(true);
  const saved = openBoardLayout(saveBoardLayout(layout));
  visible = false;
  restoreDemos(saved, icons);
  expect(visible).toBe(true);
  expect(rememberDemo(saved, icons, "table")).toBe(false);
  visible = false;
  expect(rememberDemo(saved, icons, "table")).toBe(true);
  const closed = openBoardLayout(saveBoardLayout(saved));
  visible = true;
  restoreDemos(closed, icons);
  expect(visible).toBe(false);
  expect(closed.windows).toEqual(layout.windows);
});

test("saved flags cannot launch actions or recreate missing windows", () => {
  const layout = emptyLayout();
  layout.windows.picture = { x: 0, y: 0 };
  layout.openDemos = { picture: true, book: true };
  const icon = {
    open: () => false,
    show() {
      throw new Error("Unexpected action");
    },
  };
  restoreDemos(
    layout,
    new Map([
      ["picture", icon],
      ["book", icon],
    ]),
  );
  expect(rememberDemo(layout, new Map(), "picture")).toBe(false);
});
