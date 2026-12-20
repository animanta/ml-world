import type { Components } from "canvas-ir";
import type { MountContext } from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import { PAINT_ID, paintComponent, paintingSource } from "../paint-demo";
import { origin } from "../collage";
import type { Fills } from "./paint-state";
import { isFills } from "./paint-state";
import { sampleSource } from "./sample-source";

function changed(next: Fills, previous: Fills) {
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].filter((key) => next[key] !== previous[key]);
}

export function saveFills({ document, mode }: MountContext, next: Fills, previous: Fills) {
  if (mode !== "edit" || !document.writable) {
    return;
  }
  document.edit((builder) => {
    const source = sampleSource(builder.current(), "paint");
    if (!source) {
      return;
    }
    const live = source.parameters?.paintFills;
    const path = ["parameters", "paintFills"];
    if (live === undefined) {
      builder.set(ROOT_ID, path, next);
    } else if (isFills(live)) {
      for (const key of changed(next, previous)) {
        builder.set(ROOT_ID, [...path, key], next[key]);
      }
    }
  });
}

export function paintWindow(components: Components, context: MountContext) {
  const at = origin("paint");
  const component = components.mount(
    paintComponent(paintingSource(), (next, previous) => {
      saveFills(context, next, previous);
    }),
  );
  return {
    bounds: { x: at.x - 16, y: at.y - 16 - 46, width: 782, height: 562 },
    refresh() {
      const fills = sampleSource(context.document.table(), "paint")?.parameters?.paintFills;
      component.setState({ painted: isFills(fills) ? fills : {} });
    },
    close() {
      components.unmount(PAINT_ID);
    },
  };
}
