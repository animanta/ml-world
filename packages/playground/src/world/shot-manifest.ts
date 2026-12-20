import type { MountPin } from "./shot-mounts";
import type { Shot } from "./camera-take";
import type { Performance } from "./room-performers";

interface Selection {
  source: { sourceId: string; sourceRevision: string; historyEpoch: string };
  shot: Shot;
  mounts?: MountPin[] | undefined;
  performers: Performance[];
  startMs: number;
  endMs: number;
}

async function digest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
}

function identity(value: unknown) {
  return digest(new TextEncoder().encode(JSON.stringify(value)));
}

export function interval(start: number, end: number, length: number) {
  const startMs = Math.round(start * 1000);
  const endMs = Math.round(end * 1000);
  if (
    !Number.isSafeInteger(startMs) ||
    !Number.isSafeInteger(endMs) ||
    startMs < 0 ||
    startMs >= endMs ||
    endMs > Math.round(length)
  ) {
    throw new Error("Choose an interval within the performance.");
  }
  return { startMs, endMs };
}

export async function shotManifest(selection: Selection, bytes: Uint8Array) {
  return shotIdentity(selection, await digest(bytes));
}

// Shell reorders properties when a saved table is reopened. Match that order
// even on the first render, including the coordinates of each point.
function coordinates({ x, y, z }: Shot["track"][number]["eye"]) {
  return { x, y, z };
}

export async function shotIdentity(selection: Selection, sha256: string, legacy = false) {
  const { source, shot, startMs, endMs } = selection;
  const performers = selection.performers.map(({ role, file, position }) => ({
    role,
    sha256: file.sha256,
    position: { x: position.x, y: position.y, z: position.z ?? 0 },
  }));

  const track = await identity(
    shot.track.map((sample) => {
      const { time } = sample;
      const eye = coordinates(sample.eye);
      const target = coordinates(sample.target);
      return legacy ? { time, eye, target } : { eye, target, time };
    }),
  );
  const mounted = selection.mounts?.length ? { mounts: selection.mounts } : undefined;
  const shotFields = {
    ...source,
    ...mounted,
    performanceId: await identity(mounted ? { performers, ...mounted } : performers),
    cameraId: shot.camera,
    viewId: shot.view,
    ...(shot.track.length > 1 && { cameraTakeId: track }),
    startMs,
    endMs,
    trimStartMs: 0,
    trimEndMs: endMs - startMs,
    sha256,
  };
  return { ...shotFields, renditionId: await identity(shotFields), performers, trackSha256: track };
}
