// Each role owns a character, a motion child and a separate Materials reference.
// Positions are hip anchors in room metres. Take roots are relative to the first sighting.
import { characterV1, motionV1, charactersOf } from "@canvas-ir/world-example/character";
import { insertEntity, pinComponent, removeEntity } from "@canvas-ir/world-document";
import type { WorldPosition, WorldSnapshot } from "@canvas-ir/world-document";
import type { ChangeBuilder, Table } from "ml-collab-codec";
import type { Material } from "./shell-sdk";

export const roles = ["Lead", "Partner"] as const;

export type Role = (typeof roles)[number];

export interface Performance {
  role: Role;
  file: Material;
  position: WorldPosition;
}

function ids(role: Role) {
  const actor = "cast/" + role;
  return { actor, model: actor + "/model", take: actor + "/take", motion: actor + "/motion" };
}

const modelUri = "urn:canvas-ir:motion:mannequin:1";

export function materialDigest(file: Material): string {
  const bytes = file.sha256.match(/../gu) ?? [];
  return "sha256-" + btoa(String.fromCharCode(...bytes.map((value) => Number.parseInt(value, 16))));
}

function actorOf(world: WorldSnapshot, actor: string, model: string) {
  const character = charactersOf(world).find((item) => item.entity.id === actor);
  if (!character || character.model.id !== model || character.model.uri !== modelUri) {
    throw new Error("Unsupported performer model");
  }
  return character;
}

export function savedPerformance(
  table: Table,
  world: WorldSnapshot,
  role: Role,
): Performance | undefined {
  const { actor, take, motion, model } = ids(role);
  if (!world.entities.has(actor)) {
    return undefined;
  }
  const character = actorOf(world, actor, model);
  const file = table.get(take)?.props.shellAsset as unknown as Material | undefined;
  if (
    !file ||
    character.motion?.entity.id !== motion ||
    character.motion.take.id !== take ||
    character.motion.take.digest !== materialDigest(file)
  ) {
    throw new Error("The saved character or recording is unsupported");
  }
  return { role, file, position: character.entity.worldPosition };
}

function resource(
  builder: ChangeBuilder,
  id: string,
  props: Record<string, string | Record<string, string | number>>,
) {
  builder.insertNode("$root", builder.read("$root")?.children.length ?? 0, {
    tag: "resource",
    id,
    props,
  });
}

function recordingProperties(file: Material) {
  return {
    uri: "urn:sha256:" + file.sha256,
    type: "application/json",
    digest: materialDigest(file),
    shellAsset: { ...file },
  };
}

// A picker may stay open while another director moves the actor or changes the take.
export function replaceRecording(builder: ChangeBuilder, previous: Performance, file: Material) {
  const { take } = ids(previous.role);
  const current = builder.read(take)?.props.shellAsset as unknown as Material | undefined;
  if (current?.fileId !== previous.file.fileId || current.sha256 !== previous.file.sha256) {
    throw new Error("The recording changed while choosing a take");
  }
  for (const [key, value] of Object.entries(recordingProperties(file))) {
    builder.set(take, key, value);
  }
}

export function stagePerformance(builder: ChangeBuilder, performance: Performance) {
  stageCharacter(builder, performance, recordingProperties(performance.file));
}

export function stageCharacter(
  builder: ChangeBuilder,
  { role, position }: Pick<Performance, "role" | "position">,
  recording: Parameters<typeof resource>[2],
) {
  const { actor, model, take, motion } = ids(role);
  pinComponent(builder, actor + "/rig", characterV1);
  pinComponent(builder, actor + "/play", motionV1);
  resource(builder, model, { uri: modelUri });
  resource(builder, take, recording);
  insertEntity(builder, {
    id: actor,
    kind: "character",
    component: actor + "/rig",
    position,
    resource: model,
    parameters: {},
  });
  insertEntity(
    builder,
    {
      id: motion,
      kind: "motion",
      component: actor + "/play",
      resource: take,
      position: { x: 0, y: 0, z: 0 },
      parameters: { start: 0, rate: 1, loop: false },
    },
    actor,
  );
}

export function clearPerformance(builder: ChangeBuilder, role: Role) {
  const { actor, model, take } = ids(role);
  removeEntity(builder, actor);
  builder.deleteNode(take);
  builder.deleteNode(model);
  builder.deleteNode(actor + "/rig");
  builder.deleteNode(actor + "/play");
}
