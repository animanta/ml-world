import { charactersOf } from "@canvas-ir/world-example/character";
import { projectWorld } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import type { ChangeBuilder, Table } from "ml-collab-codec";
import { stageCharacter } from "./room-performers";
import { startScene } from "./room-starter";

export const motionProfile = "canvas-ir.motion-study@1";

const takes = new Map([
  ["urn:canvas-ir:motion:wave:1", "Wave"],
  ["urn:canvas-ir:motion:squat:1", "Squat"],
  ["urn:canvas-ir:motion:reach:1", "Reach and pinch"],
]);

const rates = [1, 0.5, 0.25];

export function startMotion(builder: ChangeBuilder) {
  startScene(builder);
  builder.set(ROOT_ID, "profile", motionProfile);
  builder.set(ROOT_ID, "units", "m");
  builder.set(ROOT_ID, "y", "up");
  stageCharacter(
    builder,
    { role: "Lead", position: { x: 0, y: 1, z: 0 } },
    { uri: "urn:canvas-ir:motion:wave:1" },
  );
}

function read(world: WorldSnapshot) {
  const actor = charactersOf(world)[0];
  const clip = actor?.motion;
  if (
    !clip ||
    actor.model.uri !== "urn:canvas-ir:motion:mannequin:1" ||
    clip.entity.id !== "cast/Lead/motion" ||
    clip.take.id !== "cast/Lead/take"
  ) {
    return undefined;
  }
  return supported(clip);
}

function supported(clip: NonNullable<ReturnType<typeof charactersOf>[number]["motion"]>) {
  const { rate, start, loop } = clip.value;
  const name = takes.get(clip.take.uri);
  if (!name || !rates.includes(rate) || start !== 0 || loop) {
    return undefined;
  }
  return { name, rate, uri: clip.take.uri };
}

export function motionSettings(world: WorldSnapshot) {
  if (world.profile !== motionProfile || world.space !== "3d" || world.entities.size !== 2) {
    return undefined;
  }
  try {
    return read(world);
  } catch {
    return undefined;
  }
}

export function savedMotion(table: Table) {
  const world = projectWorld(table);
  return world.ok ? motionSettings(world.value) : undefined;
}

export type MotionEdit = "Next take" | "Speed";

function next<T>(items: T[], value: T) {
  return items[(items.indexOf(value) + 1) % items.length] ?? value;
}

export function changeMotion(builder: ChangeBuilder, edit: MotionEdit) {
  const clip = savedMotion(builder.current());
  if (!clip) {
    return;
  }
  if (edit === "Speed") {
    builder.set("cast/Lead/motion", ["parameters", "rate"], next(rates, clip.rate));
  } else {
    builder.set("cast/Lead/take", "uri", next([...takes.keys()], clip.uri));
  }
}
