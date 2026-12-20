import { projectWorld, worldToSource } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Table } from "ml-collab-codec";
import { machineSource, readMachine } from "../machine-scene";
import type { MachinePart } from "../machine-design";
import { machineDesign } from "../machine-design";

export const machineName = "Goldberg machine";

export function machineWorld(world: WorldSnapshot) {
  return (
    world.profile === "canvas-ir.machine@1" &&
    world.space === "3d" &&
    world.y === "up" &&
    world.units === "m"
  );
}

// A lighter first ball stops at the first few tiles. The shorter curve
// lets the remaining tiles carry the impulse all the way to the gold ball.
const spacing = 0.24;

const first = 4.4;

function tile(part: MachinePart, index: number, last: number) {
  const phase = (index * Math.PI) / last;
  const z = spacing * Math.sin(phase) ** 2;
  const yaw = Math.atan2((spacing * Math.sin(2 * phase) * Math.PI) / last, spacing);
  const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  return { ...part, position: { ...part.position, x: first - index * spacing, z }, rotation };
}

export function initialMachine() {
  const design = machineDesign();
  const tiles = design.parts.filter((part) => part.id.startsWith("domino"));
  const last = tiles.length - 1;
  const parts = design.parts.map((part) => {
    if (part.id === "ball" && part.body) {
      return { ...part, body: { ...part.body, mass: 0.35 } };
    }
    if (part.id === design.ball) {
      return { ...part, position: { ...part.position, x: first - last * spacing - 0.42, z: 0 } };
    }
    const index = tiles.indexOf(part);
    return index < 0 ? part : tile(part, index, last);
  });
  return machineSource({ ...design, parts });
}

export function savedMachine(table: Table) {
  const world = projectWorld(table);
  if (!world.ok || !machineWorld(world.value)) {
    throw new Error("Machine unavailable");
  }
  const design = readMachine(worldToSource(table));
  if (!design.parts.some((part) => part.kind === "ball" && part.id === design.ball && part.body)) {
    throw new Error("Missing target ball");
  }
  return design;
}
