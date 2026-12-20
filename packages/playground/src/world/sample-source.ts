import { matchesPin, projectWorld } from "@canvas-ir/world-document";
import type { WorldComponent, WorldSnapshot } from "@canvas-ir/world-document";
import type { Table } from "ml-collab-codec";
import { BOARD_COMPONENTS } from "./board-components";
import { BOARD_PROFILE } from "./board-state";
import { graph, isGraph } from "./graph-network";
import { samples } from "./desk-demos";

const declaration = BOARD_COMPONENTS.find((item) => item.name === "canvas-ir.board.window");

function validPin(pin: WorldComponent) {
  return !!declaration && matchesPin(pin, declaration);
}

function supports(world: WorldSnapshot, name: string) {
  const window = world.entities.get("windows:" + name);
  const pin = world.components.get(window?.componentId ?? "");
  return window?.kind === "window" && window.parameters?.demo === name && !!pin && validPin(pin);
}

export function sampleSource(table: Table, name: string) {
  const world = projectWorld(table);
  if (!world.ok || world.value.profile !== BOARD_PROFILE || !supports(world.value, name)) {
    return undefined;
  }
  return world.value;
}

/** Only a single sample gets the dedicated view. Mixed Worlds keep their full board. */
export function singleSample(table: Table) {
  const world = projectWorld(table);
  if (world.ok && isGraph(world.value)) {
    const network = graph(table);
    return network && network.nodes.size + network.links.length === world.value.entities.size
      ? "graph"
      : undefined;
  }
  if (!world.ok || world.value.profile !== BOARD_PROFILE || world.value.entities.size > 2) {
    return undefined;
  }
  const keys = [...world.value.entities.keys()];
  return [...samples.keys()].find(
    (name) =>
      keys.every((id) => id === "windows:" + name || id === "icons:" + name) &&
      supports(world.value, name),
  );
}
