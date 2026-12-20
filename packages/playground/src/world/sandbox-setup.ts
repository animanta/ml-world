import type { WorldSnapshot } from "@canvas-ir/world-document";
import { sandboxPieces } from "../physics-scene";
import type { SandboxPiece } from "../physics-scene";
import { BOARD_PROFILE } from "./board-state";

function valid(piece: SandboxPiece, world: WorldSnapshot) {
  return (
    piece.id.startsWith("sandbox/") &&
    piece.size >= 1 &&
    piece.size <= 620 &&
    world.entities.get(piece.id)?.componentId === "pin:" + piece.kind &&
    world.entities.get(piece.id + "/body")?.componentId === "pin:body"
  );
}

/** Only run bodies belonging to the sandbox. Leave unknown pins and other boards untouched. */
export function setup(world: WorldSnapshot) {
  if (
    world.profile !== BOARD_PROFILE ||
    world.entities.get("windows:physics")?.parameters?.demo !== "physics"
  ) {
    return undefined;
  }
  try {
    const pieces = sandboxPieces(world);
    const kinds = new Set(pieces.map((piece) => piece.kind));
    return kinds.size === 3 && pieces.every((piece) => valid(piece, world)) ? pieces : undefined;
  } catch {
    return undefined;
  }
}
