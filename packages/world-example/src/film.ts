import { ResourceLoader } from "@canvas-ir/world-document";
import type { ResourceFetch, WorldSnapshot } from "@canvas-ir/world-document";
import type { Execution } from "@canvas-ir/runtime";
import sail from "../fixtures/sail.json" with { type: "json" };

const bytes = new TextEncoder().encode(JSON.stringify(sail));

const localFilm: ResourceFetch = (uri) =>
  Promise.resolve(uri === "media:sail" ? { status: 200, bytes } : { status: 403 });

/** Admit only the retained, silent Sail revision. Never dereference a document-supplied URL. */
export async function registerFilm(
  execution: Execution,
  world: WorldSnapshot,
  fetch: ResourceFetch = localFilm,
) {
  const resource = screenResource(world);
  const result = await new ResourceLoader(fetch).load(resource);
  if (result.state !== "ready") {
    throw new Error(`Screen rendition: ${result.state}`);
  }
  if (new TextDecoder().decode(result.bytes) !== JSON.stringify(sail)) {
    throw new Error("Unrecognized Sail revision");
  }
  execution.addClock("screen");
  return execution.registerSampler("sail", "screen", {
    sample: ({ seconds }) => {
      const index = Math.floor(seconds * sail.fps);
      const frame = ((index % sail.frames.length) + sail.frames.length) % sail.frames.length;
      return { index, frame, sourceSeconds: frame / sail.fps, revision: resource.revision };
    },
  });
}

export function filmImage(frame: number) {
  return { src: "data:image/png;base64," + String(sail.frames[frame]), width: 135, height: 70 };
}

function screenResource(world: WorldSnapshot) {
  const id = world.entities.get("screen")?.resourceId;
  const resource = id && world.resourceEntries.get(id);
  if (
    !resource ||
    resource.uri !== "media:sail" ||
    resource.revision !== "1" ||
    resource.type !== "application/json" ||
    !resource.digest
  ) {
    throw new Error("Unavailable screen rendition");
  }
  return resource;
}
