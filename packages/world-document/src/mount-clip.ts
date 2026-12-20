import { Clip, drawing, easings, replayDocument } from "canvas-ir";
import type { ElementRegistry, LiveDocumentSource } from "./elements";
import type { LiveDocument, Mount } from "./mounts";
import { renderFrames } from "./playback";
import type { FrameRange } from "./playback";

/** Render a single authorized snapshot. The element has no write access or live subscription. */
export function snapshotDocument(document: LiveDocument, table = document.table()): LiveDocument {
  return {
    format: document.format,
    formatVersion: document.formatVersion,
    writable: false,
    table: () => table,
    edit: () => ({ ok: false, reason: "A rendered shot is read-only" }),
    subscribe: () => () => {},
  };
}

/** The caller supplies the resolved revision. The clip starts at local time zero. */
export function mountClip(
  mount: Mount,
  {
    registry,
    source,
    group,
  }: { registry: ElementRegistry; source: LiveDocumentSource; group: string },
  range: FrameRange,
): Clip {
  validate(range);
  const { fps, count } = range;
  const frozen = resolveSnapshot(mount, source);
  const result = registry.mount(
    mount,
    { open: () => frozen },
    { mode: "render", changed: () => {} },
  );
  if (result.state !== "mounted") {
    throw new Error(result.reason);
  }
  try {
    const frames = renderFrames(result.element, mount.placements, range);
    if (!frames.length) {
      throw new Error("The mounted element has no drawing");
    }
    return new Clip(
      frames.map((picture, index) => ({
        at: index / fps,
        ease: easings.hold,
        drawing: drawing(group, (context) => {
          replayDocument(context, picture);
        }),
      })),
      { duration: count / fps },
    );
  } finally {
    result.element.dispose();
  }
}

function validate(range: FrameRange) {
  const { fps, count, start = 0 } = range;
  if (
    !Number.isFinite(fps) ||
    fps <= 0 ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    !Number.isFinite(start)
  ) {
    throw new RangeError(
      "Expected a finite start, positive frame rate and positive whole frame count",
    );
  }
}

function resolveSnapshot(mount: Mount, source: LiveDocumentSource) {
  const opened = source.open(mount.ref.target);
  if (typeof opened === "string") {
    throw new Error(opened);
  }
  if (
    opened.format !== mount.ref.format ||
    (mount.ref.formatVersion !== undefined && opened.formatVersion !== mount.ref.formatVersion)
  ) {
    throw new Error("The document does not match the mounted format and version");
  }
  return snapshotDocument(opened);
}
