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
import { clearPerformance, stagePerformance, savedPerformance } from "../src/world/room-performers";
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
