import { materialTake, unpackRecording } from "../src/motion/material-take";
import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import {
  applyWorldChanges,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import { SCRIPTS, loadTake, synthesize } from "@canvas-ir/motion";
import { shots, writeShot } from "../src/world/camera-take";
import {
  replaceRecording,
  clearPerformance,
  stagePerformance,
  savedPerformance,
} from "../src/world/room-performers";
import { decodeRecording } from "../src/world/room-take";

function read(source: string) {
  const parsed = openWorldSource(source);
  if (!parsed.ok) {
    throw new Error(JSON.stringify(parsed.diagnostics));
  }
  const projected = projectWorld(parsed.value);
  if (!projected.ok) {
    throw new Error("Bad projection");
  }
  return { table: parsed.value, world: projected.value };
}

function recording(index: number) {
  const script = SCRIPTS[index];
  if (!script) {
    throw new Error("Expected two scripts");
  }
  const bytes = materialTake(synthesize(script, { fps: 10 }).take);
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  return {
    file: { fileId: script.name, sha256, size: bytes.length, mediaType: "application/json" },
    bytes,
  };
}

test("hosted cast retains both takes through serialization and removes just the chosen role", () => {
  const { table } = read('<world id="stage" version="5.1" space="3d" />');
  const builder = new ChangeBuilder(table, { replica: "stage", seq: 1 });
  const lead = { role: "Lead", position: { x: 1, y: 1, z: 0 }, file: recording(0).file } as const;
  const partner = {
    role: "Partner",
    position: { x: -1, y: 1, z: 0 },
    file: recording(1).file,
  } as const;
  stagePerformance(builder, lead);
  stagePerformance(builder, partner);
  const pair = read(worldToSource(applyWorldChanges(table, builder.changes)));
  expect(savedPerformance(pair.table, pair.world, "Lead")).toEqual(lead);
  expect(savedPerformance(pair.table, pair.world, "Partner")).toEqual(partner);
  const remove = new ChangeBuilder(pair.table, { replica: "stage", seq: 2 });
  clearPerformance(remove, "Lead");
  const solo = read(worldToSource(applyWorldChanges(pair.table, remove.changes)));
  expect(savedPerformance(solo.table, solo.world, "Partner")).toEqual(partner);
  expect(savedPerformance(solo.table, solo.world, "Lead")).toBeUndefined();
  expect(worldToSource(solo.table)).not.toContain(lead.file.sha256);
});

test("replacing a take preserves a concurrent move, partner and camera and rejects a stale picker", () => {
  const { table } = read('<world id="stage" version="5.1" space="3d" />');
  const builder = new ChangeBuilder(table, { replica: "stage", seq: 1 });
  const lead = { role: "Lead", position: { x: 1, y: 1, z: 0 }, file: recording(0).file } as const;
  const partner = {
    role: "Partner",
    position: { x: -1, y: 1, z: 0 },
    file: recording(1).file,
  } as const;
  stagePerformance(builder, lead);
  stagePerformance(builder, partner);
  const start = { time: 0, eye: { x: 0, y: 2, z: 3 }, target: lead.position };
  writeShot(builder, "Move", [start, { ...start, time: 1000, eye: { x: 2, y: 1, z: 4 } }]);
  const scene = read(worldToSource(applyWorldChanges(table, builder.changes)));
  const update = new ChangeBuilder(scene.table, { replica: "stage", seq: 2 });
  const position = { x: 3, y: 1, z: 2 };
  update.set("cast/Lead", "position", position);
  const file = recording(2).file;
  replaceRecording(update, lead, file);
  const saved = read(worldToSource(applyWorldChanges(scene.table, update.changes)));
  expect(savedPerformance(saved.table, saved.world, "Lead")).toEqual({ ...lead, position, file });
  expect(savedPerformance(saved.table, saved.world, "Partner")).toEqual(partner);
  expect(shots(saved.world)).toEqual(shots(scene.world));
  const stale = new ChangeBuilder(saved.table, { replica: "other", seq: 1 });
  expect(() => {
    replaceRecording(stale, lead, partner.file);
  }).toThrow("changed");
  expect(stale.changes).toHaveLength(0);
  clearPerformance(stale, "Lead");
  expect(() => {
    replaceRecording(stale, { ...lead, file }, partner.file);
  }).toThrow("changed");
});

test("a hosted recording samples from its stage origin, holds at the end and rejects altered bytes", async () => {
  const { file, bytes } = recording(0);
  const clip = await decodeRecording(file, bytes);
  expect(clip.sample(0)?.offset).toEqual({ x: 0, y: 0, z: 0 });
  expect(clip.sample(clip.length + 100)?.body === clip.sample(clip.length)?.body).toBe(true);
  expect(clip.sample(0)?.body).not.toBe(clip.sample(500)?.body);
  bytes[0] = 0;
  const error = await decodeRecording(file, bytes).catch((reason: unknown) => String(reason));
  expect(error).toContain("saved version");
});

test("Materials export keeps only the lead's main camera motion", () => {
  const { bytes } = recording(0);
  const take = loadTake(unpackRecording(bytes));
  const archived = materialTake({
    ...take,
    notes: "Private",
    images: [{ t: 0, src: "photo" }],
    video: "recording.mp4",
  });
  const clean = loadTake(unpackRecording(archived));
  expect(clean.frames).toEqual(take.frames);
  expect(clean.notes).toBeUndefined();
  expect(clean.video).toBeUndefined();
  expect(clean.images).toBeUndefined();
});
