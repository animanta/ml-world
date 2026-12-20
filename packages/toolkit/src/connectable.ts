import type { JsonValue, Point, Rect } from "canvas-ir";

/** Packages can publish data for another package's interface on a drawing. */
export type InterfacePin = { readonly name: string; readonly version: string };

export type InterfaceOffer = InterfacePin & { readonly data: JsonValue };

export type Attachment = InterfacePin & { readonly port?: string };

export const CONNECTABLE = { name: "canvas-ir.connectable", version: "1.0.0" } as const;

type Port = { readonly x: number; readonly y: number };

export type Connectable = {
  readonly outline: "box" | "ellipse";
  /** Fractions of the bounding box, with (0,0) at the top left. */
  readonly ports: Readonly<Record<string, Port>>;
  /** An explicit deletion can free the end or keep it bound for later restoration. */
  readonly onDelete: "detach" | "retain";
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function unit(value: unknown) {
  return typeof value === "number" && value >= 0 && value <= 1;
}

function validPort(value: unknown) {
  return record(value) && unit(value.x) && unit(value.y);
}

function valid(value: unknown): value is Connectable {
  return (
    record(value) &&
    (value.outline === "box" || value.outline === "ellipse") &&
    (value.onDelete === "detach" || value.onDelete === "retain") &&
    record(value.ports) &&
    Object.values(value.ports).every(validPort)
  );
}

/** Only use a unique implementation of the pinned interface. Unknown versions use the box. */
export function implementation(offers: unknown, pin: InterfacePin): unknown {
  if (!Array.isArray(offers)) {
    return undefined;
  }
  const matches: unknown[] = offers.filter(
    (item: unknown) => record(item) && item.name === pin.name && item.version === pin.version,
  );
  const [only] = matches;
  return matches.length === 1 && record(only) ? only.data : undefined;
}

export function connectable(offers: unknown, pin: InterfacePin = CONNECTABLE) {
  if (pin.name !== CONNECTABLE.name || pin.version !== CONNECTABLE.version) {
    return undefined;
  }
  const data = implementation(offers, pin);
  return valid(data) ? data : undefined;
}

export function portPosition(box: Rect, port: Port): Point {
  return { x: box.x + port.x * box.width, y: box.y + port.y * box.height };
}

/** A press near a named port keeps its identity even after the target moves. */
export function attachment(data: Connectable, box: Rect, point: Point): Attachment {
  let best = Math.min(box.width, box.height) * 0.22;
  let selected: string | undefined;
  for (const [name, port] of Object.entries(data.ports)) {
    const at = portPosition(box, port);
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (name && distance <= best) {
      best = distance;
      selected = name;
    }
  }
  return selected ? { ...CONNECTABLE, port: selected } : CONNECTABLE;
}

export interface ConnectionTarget {
  readonly box: Rect;
  readonly data: Connectable;
}

function ellipse(box: Rect, toward: Point, gap: number) {
  const middle = portPosition(box, { x: 0.5, y: 0.5 });
  const dx = toward.x - middle.x;
  const dy = toward.y - middle.y;
  const length = Math.hypot(dx, dy);
  if (!length || !box.width || !box.height) {
    return toward;
  }
  const scale = 0.5 / Math.hypot(dx / box.width, dy / box.height) + gap / length;
  return { x: middle.x + dx * scale, y: middle.y + dy * scale };
}

export function endpoint(
  pin: Attachment | undefined,
  target: ConnectionTarget | undefined,
  options: { fallback: Point; gap: number },
): Point {
  const { fallback, gap } = options;
  if (!target || !pin) {
    return fallback;
  }
  const { data, box } = target;
  const { port } = pin;
  if (port !== undefined) {
    const found = Object.hasOwn(data.ports, port) ? data.ports[port] : undefined;
    return found ? portPosition(box, found) : fallback;
  }
  return data.outline === "ellipse" ? ellipse(box, fallback, gap) : fallback;
}
