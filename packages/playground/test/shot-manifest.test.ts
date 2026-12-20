import { test, expect } from "bun:test";
import { interval, shotManifest } from "../src/world/shot-manifest";

const source = { sourceId: "stage", sourceRevision: "17", historyEpoch: "production" };

const start = { time: 0, eye: { x: 0, y: 1, z: 5 }, target: { x: 0, y: 1, z: 0 } };

const shot = { view: "A/view", camera: "A", track: [start] };

const lead = {
  role: "Lead",
  position: { x: 1, y: 1, z: 0 },
  file: {
    fileId: "private-reference",
    sha256: "1".repeat(64),
    mediaType: "application/zip",
    size: 120,
  },
} as const;

const selected = { source, shot, performers: [lead], ...interval(0.5, 1.525, 4000) };

const bytes = new TextEncoder().encode("movie");

test("two views pin the same performance and interval but keep distinct cameras and rendition identities", async () => {
  const fixed = await shotManifest(selected, bytes);
  const moving = await shotManifest(
    {
      ...selected,
      shot: {
        view: "B/view",
        camera: "B",
        track: [start, { ...start, time: 1200, eye: { ...start.eye, x: 2 } }],
      },
    },
    bytes,
  );
  expect(moving.performanceId).toEqual(fixed.performanceId);
  expect(moving.cameraTakeId).toBeTruthy();
  expect(fixed.cameraTakeId).toBeUndefined();
  expect(fixed.renditionId).not.toEqual(moving.renditionId);
  expect(fixed).toMatchObject({
    ...source,
    startMs: 500,
    endMs: 1525,
    trimStartMs: 0,
    trimEndMs: 1025,
    sha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
  });
  expect(JSON.stringify(fixed)).not.toContain(lead.file.fileId);
});

test("staging, source revision and encoded file changes have independent evidence", async () => {
  const fixed = await shotManifest(selected, bytes);
  const moved = await shotManifest(
    { ...selected, performers: [{ ...lead, position: { x: 2, y: 1, z: 0 } }] },
    bytes,
  );
  const later = await shotManifest(
    { ...selected, source: { ...source, sourceRevision: "18" } },
    bytes,
  );
  const encoded = await shotManifest(selected, new Uint8Array([1, 2]));
  expect(moved.performanceId).not.toEqual(fixed.performanceId);
  expect(later.performanceId).toEqual(fixed.performanceId);
  expect(encoded.sha256).not.toEqual(fixed.sha256);
  expect(new Set([fixed, moved, later, encoded].map((item) => item.renditionId)).size).toBe(4);
  expect(await shotManifest(selected, bytes)).toEqual(fixed);
});

test("invalid and sub-millisecond empty trims fail before rendering", () => {
  for (const [from, to] of [
    [-1, 1],
    [1, 1.0001],
    [2, 1],
    [0, 3.5],
    [NaN, 2],
  ] as const) {
    expect(() => interval(from, to, 3000)).toThrow();
  }
});
