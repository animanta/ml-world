import { rotate, STILL } from "@canvas-ir/world-document";
import type {
  ElementPackage,
  LiveDocument,
  WorldPosition,
  WorldRotation,
} from "@canvas-ir/world-document";
import type { JsonObject } from "ml-collab-codec";

export interface PanelSpace {
  position: WorldPosition;
  rotation?: WorldRotation | undefined;
  extent: WorldPosition;
}

/** Save dimensions only. A viewer of the host may lack permission to see the source. */
export function measureView(view: ElementPackage, document: LiveDocument, parameters: JsonObject) {
  const element = view.mount({
    document,
    parameters,
    mode: view.modes.includes("present") ? "present" : "edit",
    time: () => STILL,
    changed() {},
  });
  try {
    return element.space();
  } finally {
    element.dispose();
  }
}

export function deskExtent({ x, y }: WorldPosition, units: number) {
  return { x: x * units, y: y * units };
}

// Project the three local half-axes onto the new panel's horizontal, vertical and depth axes.
function bounds({ position, rotation, extent }: PanelSpace, right: WorldPosition) {
  const axes = [
    rotate({ x: extent.x, y: 0 }, rotation),
    rotate({ x: 0, y: extent.y }, rotation),
    rotate({ x: 0, y: 0, z: extent.z ?? 0 }, rotation),
  ];
  function project(dot: (p: WorldPosition) => number) {
    return {
      center: dot(position),
      radius: axes.reduce((sum, axis) => sum + Math.abs(dot(axis)), 0),
    };
  }
  return {
    across: project(({ x, z = 0 }) => right.x * x + (right.z ?? 0) * z),
    vertical: project(({ y }) => y),
    depth: project(({ x, z = 0 }) => right.x * z - (right.z ?? 0) * x),
  };
}

type Axis = ReturnType<typeof bounds>["across"];

function overlaps(first: Axis, second: Axis, gap: number) {
  return Math.abs(first.center - second.center) < first.radius + second.radius + gap;
}

/** Find the closest gap on either side, leaving authored panels where they are. */
export function placePanel(panel: PanelSpace, others: Iterable<PanelSpace>) {
  const room = panel.rotation && "w" in panel.rotation;
  const right = room ? rotate({ x: 1, y: 0 }, panel.rotation) : { x: 1, y: 0, z: 0 };
  const gap = room ? 0.1 : 24;
  const offset = nearest(intervals(panel, others, { right, gap }));
  const { position } = panel;
  if (!offset) {
    return position;
  }
  const x = position.x + offset * right.x;
  return room
    ? { ...position, x, z: (position.z ?? 0) + offset * (right.z ?? 0) }
    : { ...position, x };
}

function intervals(
  panel: PanelSpace,
  others: Iterable<PanelSpace>,
  { right, gap }: { right: WorldPosition; gap: number },
) {
  const current = bounds(panel, right);
  const blocked = [];
  for (const other of others) {
    const { across, vertical, depth } = bounds(other, right);
    if (!overlaps(vertical, current.vertical, gap) || !overlaps(depth, current.depth, gap)) {
      continue;
    }
    const center = across.center - current.across.center;
    const radius = across.radius + current.across.radius + gap;
    blocked.push({ left: center - radius, right: center + radius });
  }
  return blocked;
}

function nearest(blocked: { left: number; right: number }[]) {
  let forward = 0;
  let back = 0;
  for (const { left, right } of blocked.sort((first, second) => first.left - second.left)) {
    if (left < forward) {
      forward = Math.max(forward, right);
    }
  }
  for (const { left, right } of blocked.sort((first, second) => second.right - first.right)) {
    if (right > back) {
      back = Math.min(back, left);
    }
  }
  return forward <= -back ? forward : back;
}

/** Frame the new desk view together with the panels it would have covered. */
export function deskFrame(
  panel: PanelSpace,
  position: WorldPosition,
  others: Iterable<PanelSpace>,
) {
  const right = { x: 1, y: 0 };
  const current = bounds(panel, right);
  const { x, y } = panel.extent;
  let left = position.x - x;
  let top = position.y - y;
  let end = position.x + x;
  let bottom = position.y + y;
  for (const other of others) {
    const { across, vertical } = bounds(other, right);
    if (overlaps(across, current.across, 24) && overlaps(vertical, current.vertical, 24)) {
      left = Math.min(left, across.center - across.radius);
      top = Math.min(top, vertical.center - vertical.radius);
      end = Math.max(end, across.center + across.radius);
      bottom = Math.max(bottom, vertical.center + vertical.radius);
    }
  }
  return { x: left, y: top, width: end - left, height: bottom - top };
}
