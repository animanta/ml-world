import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { Scene } from "canvas-ir";
import { openBoardLayout } from "../src/world/board-layout";
import { exportBoard, exportDrawing, reopenBoard } from "./check-playground-files";
import { chooseSample } from "./check-sample-chooser";

export async function checkAuthoredSettings(page: Page) {
  const pelican = page.getByRole("button", { name: "Open or close Pelican", exact: true });
  await pelican.press("Enter");
  await page.getByRole("button", { name: "Stop pedaling", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Ride", exact: true }).waitFor();
  const source = await exportBoard(page);
  assert.equal(openBoardLayout(source).pelicanAutoplay, false);
  await reopenBoard(page, source);
  await pelican.press("Enter");
  await page.getByRole("button", { name: "Ride", exact: true }).waitFor();
  await page.evaluate(() => {
    window.playgroundWorld?.setPelicanAutoplay(true);
  });
  await page.getByRole("button", { name: "Stop pedaling", exact: true }).waitFor();
  await pelican.press("Enter");
  await checkWrap(page);
}

async function checkWrap(page: Page) {
  await page.evaluate(() => {
    window.playgroundWorld?.setTextFlow({ margin: 9, fontSize: 16 });
  });
  await chooseSample(page, "Text around shapes");
  await page.waitForFunction(() =>
    window.playgroundWorld
      ?.listSamples()
      .some((id) => window.playgroundWorld?.readComponent(id)?.component === "Text around shapes"),
  );
  await page.getByRole("button", { name: "Apply text settings" }).press("Enter");
  await page.waitForFunction(() =>
    window.playgroundWorld
      ?.listSamples()
      .some((id) => window.playgroundWorld?.readComponent(id)?.flow?.fontSize === 16),
  );
  await verifyCopy(page);
}

async function verifyCopy(page: Page) {
  const id = "sample:wrapped-copy";
  await page.evaluate(async (key) => {
    const board = window.playgroundWorld;
    await board?.addSample({
      id: key,
      component: "Text around shapes",
      position: { x: 100, y: 50 },
    });
    await board?.setSampleFlow(key, { margin: 4, fontSize: 18 });
    board?.moveSample(key, { x: 650, y: 150 });
  }, id);
  const source = await exportBoard(page);
  await reopenBoard(page, source);
  const layout = openBoardLayout(await exportBoard(page));
  assert.equal(layout.samples[id]?.flow?.fontSize, 18);
  assert.equal(layout.samples[id].position.x, 650);
  assert(Object.values(layout.samples).some((sample) => sample.flow?.fontSize === 16));
  const scene = new Scene(await exportDrawing(page));
  assert(
    scene.groupOps(id).some((key) => {
      const op = scene.get(key);
      return op?.kind === "text" && op.style.font.includes("18px");
    }),
  );
  assert(await page.evaluate((key) => window.playgroundWorld?.removeSample(key), id));
}
