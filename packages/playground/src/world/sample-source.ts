import { motionSettings } from "./motion-sample";
import { rideCourse } from "./ride-course";
import { machineWorld } from "./machine-sample";
import { setup } from "./sandbox-setup";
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
  if (!world.ok) {
    return undefined;
  }
  if (["machine", "ride", "motion"].includes(name)) {
    return dedicated(world.value) === name ? world.value : undefined;
  }
  if (world.value.profile !== BOARD_PROFILE || !supports(world.value, name)) {
    return undefined;
  }
  return name === "physics" && !setup(world.value) ? undefined : world.value;
}

/** Only a single sample gets the dedicated view. Mixed Worlds keep their full board. */
export function singleSample(table: Table) {
  const world = projectWorld(table);
  if (!world.ok) {
    return undefined;
  }
  const name = dedicated(world.value);
  if (name) {
    return name;
  }
  if (isGraph(world.value)) {
    const network = graph(table);
    return network && network.nodes.size + network.links.length === world.value.entities.size
      ? "graph"
      : undefined;
  }
  if (supports(world.value, "physics")) {
    return onlySandbox(world.value);
  }
  return singleWindow(world.value);
}

function dedicated(world: WorldSnapshot) {
  if (motionSettings(world)) {
    return "motion";
  }
  if (machineWorld(world)) {
    return "machine";
  }
  return rideCourse(world) ? "ride" : undefined;
}

function onlySandbox(world: WorldSnapshot) {
  const pieces = setup(world);
  return pieces &&
    world.entities.size === pieces.length * 2 + 2 &&
    world.entities.has("icons:physics")
    ? "physics"
    : undefined;
}

function singleWindow(world: WorldSnapshot) {
  if (world.profile !== BOARD_PROFILE || world.entities.size > 2) {
    return undefined;
  }
  const keys = [...world.entities.keys()];
  return [...samples.keys()].find(
    (name) =>
      keys.every((id) => id === "windows:" + name || id === "icons:" + name) &&
      supports(world, name),
  );
}
