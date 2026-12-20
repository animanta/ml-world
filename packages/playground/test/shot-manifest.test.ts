import { rejects } from "node:assert/strict";
import { film, linkMovie } from "../src/world/shot-film";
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

test("link only the matching Materials movie to a saved shot and escape the World identity", async () => {
  const manifest = await shotManifest(selected, bytes);
  const stage = { source, cameras: [shot], performers: [lead], length: 4000 };
  const file = {
    fileId: "movie",
    mediaType: "video/mp4",
    size: bytes.length,
    sha256: manifest.sha256,
  };
  const angle = await linkMovie(stage, manifest, file);
  expect(angle.fileId).toBe("movie");
  await rejects(linkMovie(stage, manifest, { ...file, sha256: "2".repeat(64) }), /match/);
  await rejects(
    linkMovie({ ...stage, source: { ...source, sourceRevision: "18" } }, manifest, file),
    /match/,
  );
  await rejects(linkMovie(stage, manifest, { ...file, fileId: '" invalid="' }), /MP4/);
  await rejects(linkMovie(stage, null, file), /shot.json/);
  const markup = film([{ ...angle, sourceId: 'stage"><&' }]);
  expect(markup).toContain('world-source="stage&quot;&gt;&lt;&amp;"');
  expect(markup).toContain('world-source-start="0.5s" world-source-end="1.525s"');
  expect(markup).toContain('source-start="0s" source-end="1.025s"');
  expect(markup).not.toContain(lead.file.fileId);
});

test("each film row has its own camera selection and two pinned alternatives", async () => {
  const first = { ...(await shotManifest(selected, bytes)), fileId: "still" };
  const second = {
    ...first,
    viewId: "B/view",
    fileId: "move",
    cameraId: "B",
    cameraTakeId: "take",
  };
  const markup = film([first, second]);
  expect(markup.match(/<av-video /g)).toHaveLength(4);
  expect(markup.match(/<av-visual /g)).toHaveLength(2);
  expect(markup.match(/world-camera-take="take"/g)).toHaveLength(3);
  expect(markup).toContain('start="1.025s" end="2.05s"');
  expect(() => film([first, first])).toThrow("another view");
  for (const field of [
    "sourceRevision",
    "historyEpoch",
    "performanceId",
    "sourceId",
    "startMs",
    "endMs",
  ]) {
    expect(() => film([first, { ...second, [field]: "different" }])).toThrow("another view");
  }
});

test("fresh and reopened moves keep the same identity and accept both 2.13.0 exports", async () => {
  const track = [start, { ...start, time: 1000 }];
  const fresh = await shotManifest({ ...selected, shot: { ...shot, track } }, bytes);
  const reopened = {
    ...shot,
    track: track.map(({ target, eye, time }) => ({
      eye: { z: eye.z, y: eye.y, x: eye.x },
      target,
      time,
    })),
  };
  expect(await shotManifest({ ...selected, shot: reopened }, bytes)).toEqual(fresh);
  // Fixed values from the original exporter, before and after Shell normalized the keys.
  const initial = "08a35e41924cd8c4589341b26ae4a59d9c00aaf7c3831f36d1d5a37cd960721f";
  const normalized = "71a97fdf5807af7c9a99cbd66531f792a2f1ea01b6af24b003e188a13fa26a11";
  expect(fresh.renditionId).toBe(normalized);
  const stage = { source, cameras: [reopened], performers: [lead], length: 4000 };
  const file = {
    fileId: "movie",
    sha256: fresh.sha256,
    size: bytes.length,
    mediaType: "video/mp4",
  };
  for (const renditionId of [initial, normalized]) {
    const data = { ...fresh, renditionId };
    expect((await linkMovie(stage, data, file)).renditionId).toBe(renditionId);
    await rejects(linkMovie(stage, data, { ...file, sha256: "4".repeat(64) }), /match/);
  }
});

test("all angles must use the same mounted history, revision and package", async () => {
  const pin = {
    mountId: "stage-1",
    referenceId: "score-ref",
    format: "score",
    version: "1",
    historyEpoch: "act",
    revision: 3,
    element: "stage",
    declaration: "1",
    implementation: "1",
    packageDigest: "a",
  };
  const mounts = [pin];
  const original = await shotManifest({ ...selected, mounts }, bytes);
  const stage = { source, cameras: [shot], performers: [lead], mounts, length: 4000 };
  const file = {
    fileId: "still",
    mediaType: "video/mp4",
    size: bytes.length,
    sha256: original.sha256,
  };
  const first = await linkMovie(stage, original, file);
  const other = { ...selected, shot: { ...shot, view: "B/view", camera: "B" } };
  const second = await shotManifest({ ...other, mounts }, bytes);
  expect(film([first, { ...second, fileId: "other" }])).toContain('world-camera="B"');
  for (const change of [{ revision: 4 }, { historyEpoch: "new" }, { packageDigest: "b" }]) {
    const changed = [{ ...pin, ...change }];
    await rejects(linkMovie({ ...stage, mounts: changed }, original, file), /match/);
    const newer = await shotManifest({ ...other, mounts: changed }, bytes);
    expect(() => film([first, { ...newer, fileId: "other" }])).toThrow("another view");
  }
});
