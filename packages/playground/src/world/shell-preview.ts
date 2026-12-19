import { Scene } from "canvas-ir";
import type { WorldEntity, WorldSnapshot } from "@canvas-ir/world-document";
import { isUntouched } from "./shell-board";
import type { SavedPreview } from "./shell-sdk";

// Only fixed categories and absolute top-level positions leave the editor.
// Never copy the live canvas, aliases, package parameters or mounted content.
const categories = new Map([
  ["drawing", "drawing"],
  ["note", "note"],
  ["light", "light"],
  ["mesh", "object"],
  ["window", "window"],
  ["icon", "icon"],
  ["card", "card"],
  ["link", "link"],
  ["morph", "widget"],
  ["windows", "window"],
  ["icons", "icon"],
  ["widget", "widget"],
  ["sample", "sample"],
]);

const omitted = new Set(["inventory", "drawings", "work", "body", "placement"]);

function shared(item: WorldEntity) {
  return (
    !item.owner &&
    !item.parentId &&
    !item.relativeTo &&
    !item.documentId &&
    !item.resourceId &&
    !omitted.has(item.kind)
  );
}

interface Marker {
  x: number;
  y: number;
  category: string;
}

function boardPoint(world: WorldSnapshot, item: WorldEntity) {
  const { x, y } = item.position;
  const top = world.y === "up" ? -y : y;
  const drawing = item.drawingId && world.drawings.get(item.drawingId);
  if (!drawing) {
    return { x, y: top };
  }
  const root = drawing.document.groups?.find((group) => !group.parent);
  const box = root && new Scene(drawing.document).bounds(root.id, "geometry");
  return box ? { x: x + box.x + box.width / 2, y: top + box.y + box.height / 2 } : { x, y: top };
}

function markers(world: WorldSnapshot) {
  const points: Marker[] = [];
  for (const item of world.entities.values()) {
    if (!shared(item)) {
      continue;
    }
    const { x, y, z = 0 } = item.position;
    const category = categories.get(item.kind) ?? "item";
    if (world.space === "3d") {
      points.push({ x: x - z, y: (x + z) / 2 - y, category });
    } else {
      points.push({ ...boardPoint(world, item), category });
    }
  }
  return points;
}

function summary(points: Marker[]) {
  const counts = new Map<string, number>();
  for (const { category } of points) {
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => String(count) + " " + name + (count === 1 ? "" : "s"))
    .join(", ");
}

function layout(points: Marker[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const scale = Math.min(340 / (right - left), 170 / (bottom - top));
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    scale: Number.isFinite(scale) ? scale : 1,
  };
}

function thumbnail(points: Marker[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 216;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return undefined;
  }
  const center = layout(points);
  ctx.fillStyle = "#f3f5fa";
  ctx.fillRect(0, 0, 384, 216);
  ctx.strokeStyle = "#d7dce8";
  for (let x = 12; x < 384; x += 24) {
    for (let y = 12; y < 216; y += 24) {
      ctx.strokeRect(x, y, 1, 1);
    }
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  for (const point of points) {
    const x = Math.round(192 + (point.x - center.x) * center.scale);
    const y = Math.round(108 + (point.y - center.y) * center.scale);
    ctx.fillStyle = color(point.category);
    ctx.beginPath();
    ctx.roundRect(x - 9, y - 6, 18, 12, 3);
    ctx.fill();
    ctx.stroke();
  }
  const png = canvas.toDataURL().split(",")[1];
  return png && png.length <= 49152 ? png : undefined;
}

function color(category: string) {
  if (category === "light" || category === "note") {
    return "#df9122";
  }
  return category === "drawing" || category === "object" ? "#16857d" : "#6752bc";
}

// A missing canvas or unsupported encoding still permits the text summary.
function previewImage(points: Marker[]) {
  try {
    return typeof document === "undefined" ? undefined : thumbnail(points);
  } catch {
    return undefined;
  }
}

export function savedPreview(world: WorldSnapshot, revision: number): SavedPreview {
  if (isUntouched(world)) {
    return { revision, description: "New World with no saved items." };
  }
  const points = markers(world);
  const title = world.space === "3d" ? "3D room" : "2D board";
  if (!points.length) {
    const description = world.entities.size
      ? title + " with no shared items to preview."
      : "Empty " + title + ".";
    return { revision, description };
  }
  const description = title + " with " + summary(points) + ".";
  const png = previewImage(points);
  return {
    revision,
    description,
    ...(png ? { image: { png, alt: "Layout of the " + description } } : {}),
  };
}
