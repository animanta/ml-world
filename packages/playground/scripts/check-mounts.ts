// The mounted-board page: a card dragged on the table's board is saved in the
// board document; a card dragged off the board is placed by the room and stays
// in the board where the board put it.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";

/** Canvas points of the table board's cards in the page's first view, at a 1400 by 900 window. */
const IDEA = { x: 462, y: 242 };

const CHART = { x: 470, y: 255 };

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const canvas = await page.locator("canvas").boundingBox();
  assert(canvas);
  await page.mouse.move(canvas.x + from.x, canvas.y + from.y);
  await page.mouse.down();
  await page.mouse.move(canvas.x + (from.x + to.x) / 2, canvas.y + (from.y + to.y) / 2, {
    steps: 5,
  });
  await page.mouse.move(canvas.x + to.x, canvas.y + to.y, { steps: 5 });
  await page.mouse.up();
}

function positionIn(source: string, id: string): string {
  const match = new RegExp(`id="${id}"[^>]*><script[^>]*>\\{"position":(\\{[^}]*\\})`).exec(source);
  assert(match?.[1], `${id} is in the document`);
  return match[1];
}

async function cancelDrag(page: Page) {
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  assert(box);
  const x = box.x + IDEA.x;
  const y = box.y + IDEA.y;
  await page.mouse.click(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 36, { steps: 4 });
  await canvas.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse" });
  await page.mouse.up();
}

export async function checkMounts(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.reload();
  const board = page.getByLabel("Board document");
  const room = page.getByLabel("Room document");
  await board.getByText("idea").first().waitFor();
  await page.waitForTimeout(1000);
  const before = await board.innerText();
  const initial = await room.innerText();
  await cancelDrag(page);
  assert.equal(await board.innerText(), before);
  assert.equal(await room.innerText(), initial);
  await drag(page, IDEA, { x: 500, y: 250 });
  await page.getByText("Saved in the board: idea moved.").waitFor();
  assert.notEqual(positionIn(await board.innerText(), "idea"), positionIn(before, "idea"));
  assert.doesNotMatch(await room.innerText(), /placement/);
  const chart = positionIn(await board.innerText(), "chart");
  await drag(page, CHART, { x: 640, y: 300 });
  await page.getByText(/Placed in the room: chart/).waitFor();
  assert.match(await room.innerText(), /id="table-board~chart" kind="placement"/);
  assert.equal(positionIn(await board.innerText(), "chart"), chart);
  await drag(page, { x: 640, y: 300 }, CHART);
  await page.getByText(/chart moved back onto the board/).waitFor();
  assert.doesNotMatch(await room.innerText(), /placement/);
}
