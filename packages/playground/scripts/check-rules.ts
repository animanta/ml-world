import assert from "node:assert/strict";
import type { FrameLocator, Page } from "playwright-core";
import { openReinforced, reinforcedWall } from "./check-reinforced";

const WON = "Wall broken, tile through";

const TURNS = "#turns .corridor";

const CLOCK = "#clock .corridor";

async function playTurns(game: FrameLocator, result: string): Promise<void> {
  const turns = game.locator("#turns");
  const confirm = turns.getByRole("button", { name: "Confirm move" });
  await turns.getByText("Choose a move", { exact: true }).waitFor();
  assert(await confirm.isDisabled());
  await turns.getByRole("button", { name: "Approach" }).click();
  await turns.getByText("Confirm approach?", { exact: true }).waitFor();
  assert.equal(await turns.locator(".counter").textContent(), "2 moves left");
  await confirm.click();
  await turns.getByText("1 move left", { exact: true }).waitFor();
  await turns.getByRole("button", { name: "Cross" }).click();
  await confirm.click();
  await turns.getByText(result, { exact: true }).waitFor();
}

async function boostUntil(page: Page, game: FrameLocator, result: string): Promise<void> {
  const clock = game.locator("#clock");
  await clock.getByRole("button", { name: "Start", exact: true }).click();
  await page.keyboard.down("Space");
  try {
    await clock.getByText(result, { exact: true }).waitFor();
  } finally {
    await page.keyboard.up("Space");
  }
}

/** Both rule sets sit side by side; one opened .world reaches both. */
export async function checkRules(page: Page): Promise<void> {
  const game = page.frameLocator("#rules-embed");
  await game.getByText("Ready", { exact: true }).waitFor();
  await playTurns(game, WON);
  await game.locator(`${TURNS}[data-state="broken"]`).waitFor();
  await game.locator(`${CLOCK}[data-state="intact"]`).waitFor();
  await boostUntil(page, game, WON);
  await game.locator(`${CLOCK}[data-state="broken"]`).waitFor();
  await game.getByRole("button", { name: "Play clock again" }).click();
  await game.locator("#clock").getByRole("button", { name: "Start", exact: true }).click();
  await game.getByText("Time's up", { exact: true }).waitFor();
  await game.locator(`${CLOCK}[data-state="intact"]`).waitFor();
  await openReinforced(game, TURNS);
  await reinforcedWall(game, CLOCK).waitFor();
  await playTurns(game, "Out of moves");
  await boostUntil(page, game, "Time's up");
  await reinforcedWall(game, TURNS).waitFor();
  await reinforcedWall(game, CLOCK).waitFor();
}
