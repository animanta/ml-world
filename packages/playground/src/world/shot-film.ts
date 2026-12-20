// AVML uses performance times on the visual and movie-relative trims on the
// retained video. Each row selects independently among the same camera pins.
import type { Material } from "./shell-sdk";
import { shotIdentity, interval } from "./shot-manifest";
import type { Shot } from "./camera-take";

type Manifest = Awaited<ReturnType<typeof shotIdentity>>;

type Stage = Omit<Parameters<typeof shotIdentity>[0], "shot" | "startMs" | "endMs"> & {
  cameras: Shot[];
  length: number;
};

export type Angle = Manifest & { fileId: string };

function readShot(data: unknown) {
  if (
    !(data instanceof Object) ||
    !("viewId" in data) ||
    !("renditionId" in data) ||
    !("startMs" in data) ||
    typeof data.startMs !== "number" ||
    !("endMs" in data) ||
    typeof data.endMs !== "number"
  ) {
    throw new Error("Choose shot.json from a World movie ZIP.");
  }
  return {
    startMs: data.startMs,
    endMs: data.endMs,
    viewId: data.viewId,
    renditionId: data.renditionId,
  };
}

export async function linkMovie(stage: Stage, data: unknown, file: Material): Promise<Angle> {
  const info = readShot(data);
  const shot = stage.cameras.find((item) => item.view === info.viewId);
  if (!shot || !stage.performers.length || !stage.length) {
    throw new Error("Open the saved room and load its performers first.");
  }
  if (
    !/^[\w-]{1,128}$/.test(file.fileId) ||
    !/^[a-f0-9]{64}$/.test(file.sha256) ||
    file.mediaType !== "video/mp4"
  ) {
    throw new Error("Select an MP4 from Materials.");
  }
  const range = interval(info.startMs / 1000, info.endMs / 1000, stage.length);
  const selected = { ...stage, shot, ...range };
  return matchRendition(selected, file, info.renditionId);
}

async function matchRendition(
  selected: Parameters<typeof shotIdentity>[0],
  file: Material,
  expected: unknown,
) {
  let manifest = await shotIdentity(selected, file.sha256);
  if (manifest.renditionId !== expected) {
    // Older exports made before the first reload serialized time first.
    manifest = await shotIdentity(selected, file.sha256, true);
  }
  if (manifest.renditionId !== expected) {
    throw new Error("The movie or saved scene doesn’t match this shot.");
  }
  return { ...manifest, fileId: file.fileId };
}

function seconds(milliseconds: number) {
  return String(milliseconds / 1000) + "s";
}

function escapeAttribute(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function pins(angle: Angle) {
  const { sourceId, sourceRevision, viewId, cameraId, performanceId, cameraTakeId } = angle;
  const attrs = {
    "world-source": sourceId,
    "world-revision": sourceRevision,
    "world-view": viewId,
    "world-camera": cameraId,
    "world-performance": performanceId,
    ...(cameraTakeId && { "world-camera-take": cameraTakeId }),
  };
  return Object.entries(attrs)
    .map(([key, value]) => key + '="' + escapeAttribute(value) + '"')
    .join(" ");
}

function video(angle: Angle, id: string) {
  const { fileId, sha256, renditionId, startMs, endMs, trimStartMs, trimEndMs } = angle;
  return `<av-video id="${id}" src="/v1/workspaces/pilot/files/${fileId}"
retained-file="${fileId}" retained-version="${sha256}" retained-sha256="${sha256}"
${pins(angle)} world-rendition="${renditionId}"
world-source-start="${seconds(startMs)}" world-source-end="${seconds(endMs)}"
source-start="${seconds(trimStartMs)}" source-end="${seconds(trimEndMs)}"></av-video>`;
}

function row(angle: Angle, index: number, angles: Angle[]) {
  const number = String(index + 1);
  const duration = angle.endMs - angle.startMs;
  const videos = angles.map((item, position) =>
    video(item, "movie-" + number + "-" + String(position + 1)),
  );
  return `<av-row id="row-${number}" title="Angle ${number}" start="${seconds(index * duration)}" end="${seconds((index + 1) * duration)}">
<av-visual id="shot-${number}" ${pins(angle)} source-start="${seconds(angle.startMs)}" source-end="${seconds(angle.endMs)}">
<av-desc>World angle ${number}</av-desc>${videos.join("\n")}</av-visual></av-row>`;
}

export function film(angles: Angle[]) {
  const [first, second] = angles;
  if (!first || angles.length > 2) {
    throw new Error("Choose one or two angles.");
  }
  if (second) {
    const keys = [
      "sourceId",
      "sourceRevision",
      "historyEpoch",
      "performanceId",
      "startMs",
      "endMs",
    ] as const;
    if (first.viewId === second.viewId || keys.some((key) => first[key] !== second[key])) {
      throw new Error("Choose another view of the same performance, revision and interval.");
    }
  }
  const duration = seconds((first.endMs - first.startMs) * angles.length);
  return `<av-script version="0.3" fps="20"><av-scene id="world" title="World" duration="${duration}">
${angles.map(row).join("\n")}
</av-scene></av-script>`;
}
