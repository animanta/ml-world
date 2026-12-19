// What the Animanta editor does to shape a room World, as Codec writes: add a
// piece (a box, a sphere, a cylinder or a lamp), turn an entity about the
// vertical, recolor it, or remove it. Pieces pin the room components they
// need, so a World that had none can grow into a room.
import {
  insertEntity,
  pinComponent,
  removeEntity,
  setEntityParameters,
  turnEntity,
} from "@canvas-ir/world-document";
import type { WorldPosition, WorldRotation, WorldSnapshot } from "@canvas-ir/world-document";
import type { MeshShape } from "@canvas-ir/world-example/room";
import { lightV1, meshV1, meshExtent } from "@canvas-ir/world-example/room";
import { BODY, bodyV12 } from "@canvas-ir/world-example/body";
import type { Collider } from "@canvas-ir/world-example/body";
import type { ChangeBuilder } from "ml-collab-codec";

export const PIECES = {
  box: {
    label: "Box",
    kind: "mesh",
    physics: "moves",
    parameters: { shape: "box", extent: { x: 0.6, y: 0.6, z: 0.6 }, color: "#d97706" },
  },
  sphere: {
    label: "Ball",
    kind: "mesh",
    physics: "moves",
    parameters: { shape: "sphere", radius: 0.3, color: "#2563eb" },
  },
  cylinder: {
    label: "Column",
    kind: "mesh",
    physics: "fixed",
    parameters: { shape: "cylinder", radius: 0.2, height: 1.2, color: "#9ca3af" },
  },
  lamp: {
    label: "Lamp",
    kind: "light",
    physics: "none",
    parameters: { type: "point", color: "#fff4e0", intensity: 0.8 },
  },
} as const;

export type Piece = keyof typeof PIECES;

/** What happens to a piece when the room plays: nothing, it falls and is pushed, or it stays put and others hit it. */
export type Physics = "none" | "moves" | "fixed";

type Write = (builder: ChangeBuilder) => void;

/** The pin a World already has for a component, or the one a piece adds. */
function pinFor(world: WorldSnapshot, name: string, fallback: string): string {
  for (const component of world.components.values()) {
    if (component.name === name && !component.package) {
      return component.id;
    }
  }
  return world.components.has(fallback) ? freshId(world, fallback) : fallback;
}

/** An ID for a new piece that the World does not use yet. */
function freshId(world: WorldSnapshot, piece: string): string {
  const taken = new Set([
    ...world.entities.keys(),
    ...world.components.keys(),
    ...world.cameras.keys(),
  ]);
  let index = 1;
  while (taken.has(`${piece}-${String(index)}`)) {
    index += 1;
  }
  return `${piece}-${String(index)}`;
}

/** Adds a piece at `position`, pinning its component if the World has no pin for it. */
export function addPiece(
  world: WorldSnapshot,
  piece: Piece,
  position: WorldPosition,
): { id: string; write: Write } {
  const { kind, parameters, physics } = PIECES[piece];
  const declaration = kind === "mesh" ? meshV1 : lightV1;
  const pin = pinFor(world, declaration.name, `pin:${kind}`);
  const id = freshId(world, piece);
  return {
    id,
    write: (builder) => {
      if (!world.components.has(pin)) {
        pinComponent(builder, pin, declaration);
      }
      insertEntity(builder, {
        id,
        kind,
        component: pin,
        position,
        extent: kind === "mesh" ? meshExtent(parameters) : { x: 0, y: 0, z: 0 },
        parameters: structuredClone(parameters),
      });
      if (physics !== "none") {
        insertBody(builder, { world, id, physics, shape: parameters });
      }
    },
  };
}

/** The `body` child that makes an entity physical, when it has one. */
function bodyChild(world: WorldSnapshot, id: string) {
  return [...world.entities.values()].find(
    (entity) => entity.parentId === id && entity.kind === "body",
  );
}

/** How an entity behaves when the room plays. */
export function physicsOf(world: WorldSnapshot, id: string): Physics {
  const mass = bodyChild(world, id)?.parameters?.mass;
  if (typeof mass !== "number") {
    return "none";
  }
  return mass > 0 ? "moves" : "fixed";
}

/** The collider that fits a mesh's shape: its box, its sphere, or the convex hull of anything else. */
function colliderFor(shape: Readonly<Record<string, unknown>>): Collider {
  const { extent, radius } = shape as {
    extent?: { x: number; y: number; z: number };
    radius?: number;
  };
  if (shape.shape === "box" && extent) {
    return { shape: "box", extent: { ...extent } };
  }
  if (shape.shape === "sphere" && typeof radius === "number") {
    return { shape: "sphere", radius };
  }
  return { shape: "hull" };
}

interface NewBody {
  readonly world: WorldSnapshot;
  readonly id: string;
  readonly physics: Exclude<Physics, "none">;
  readonly shape: Readonly<Record<string, unknown>>;
}

function insertBody(builder: ChangeBuilder, { world, id, physics, shape }: NewBody): void {
  const pin = pinFor(world, BODY, "pin:body");
  if (!world.components.has(pin) && !builder.read(pin)) {
    pinComponent(builder, pin, bodyV12);
  }
  insertEntity(
    builder,
    {
      id: `${id}/body`,
      kind: "body",
      extent: meshExtent(shape as unknown as MeshShape),
      component: pin,
      position: { x: 0, y: 0, z: 0 },
      parameters: {
        mass: physics === "moves" ? 1 : 0,
        friction: 0.5,
        restitution: 0.2,
        collider: { ...colliderFor(shape) },
      },
    },
    id,
  );
}

/** Makes a mesh move or stay put when the room plays, or takes its body away. */
export function setPhysics(world: WorldSnapshot, id: string, physics: Physics): Write {
  const body = bodyChild(world, id);
  const shape = world.entities.get(id)?.parameters ?? {};
  return (builder) => {
    if (body) {
      removeEntity(builder, body.id);
    }
    if (physics !== "none") {
      insertBody(builder, { world, id, physics, shape });
    }
  };
}

/** The quaternion for a turn of `degrees` about the vertical. */
function yawRotation(degrees: number): WorldRotation {
  const half = (degrees * Math.PI) / 360;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/** How far an entity is turned about the vertical, in whole degrees. */
export function yawOf(rotation: WorldRotation | undefined): number {
  if (!rotation || "angle" in rotation) {
    return 0;
  }
  const degrees =
    (Math.atan2(
      2 * (rotation.w * rotation.y + rotation.x * rotation.z),
      1 - 2 * (rotation.y ** 2 + rotation.x ** 2),
    ) *
      180) /
    Math.PI;
  return Math.round(degrees * 10) / 10;
}

export function turn(id: string, degrees: number): Write {
  return (builder) => {
    turnEntity(builder, id, degrees === 0 ? undefined : yawRotation(degrees));
  };
}

export function recolor(world: WorldSnapshot, id: string, color: string): Write {
  const parameters = { ...(world.entities.get(id)?.parameters ?? {}), color };
  return (builder) => {
    setEntityParameters(builder, id, parameters);
  };
}

export function remove(id: string): Write {
  return (builder) => {
    removeEntity(builder, id);
  };
}
