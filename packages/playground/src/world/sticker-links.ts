import { mountsOf, releaseItem, matchesPin } from "@canvas-ir/world-document";
import type { Mount, WorldSnapshot } from "@canvas-ir/world-document";
import type { ChangeBuilder, JsonObject, JsonValue } from "ml-collab-codec";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import { mountedKey } from "./desk-links";

interface Host {
  world: WorldSnapshot;
  builder: ChangeBuilder;
}

interface Drop {
  panel: string;
  sticker: string;
  destination: "host" | "child";
}

// An ownership change affects all live views of this source, even if the
// user dropped from just one. A pinned historical revision stays independent.
function releaseViews(host: Host, drop: Drop, panel: Mount) {
  const keys = new Set<string>();
  for (const view of mountsOf(host.world).values()) {
    if (!sameSource(view, panel)) {
      continue;
    }
    if (drop.destination === "child" && view.placements.has(drop.sticker)) {
      throw new Error("Existing placement conflicts with incoming sticker");
    }
    keys.add(mountedKey(view.entity.id, view.ref.target, drop.sticker));
    releaseItem(host.builder, view, drop.sticker);
  }
  return keys;
}

function sameSource(view: Mount, panel: Mount) {
  return (
    view.ref.target === panel.ref.target &&
    view.ref.format === panel.ref.format &&
    view.ref.revision === undefined &&
    matchesPin(view.element, worldMountElement.declaration)
  );
}

function endpoint(value: JsonValue | undefined): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function links(world: WorldSnapshot) {
  return [...world.entities.values()]
    .filter((entity) => entity.kind === "link")
    .flatMap((entity) =>
      (["from", "to"] as const).map((side) => ({
        id: entity.id,
        side,
        end: entity.parameters?.[side],
      })),
    );
}

function checkChildLinks(world: WorldSnapshot, name: string) {
  for (const { end } of links(world)) {
    if (endpoint(end) && end.target === name) {
      throw new Error("Detach the child board's arrow first");
    }
  }
}

export function reconnect(
  host: Host,
  child: Host,
  move: { name: string; drop: Drop; panel: Mount },
) {
  const { name, drop, panel } = move;
  const key = mountedKey(drop.panel, panel.ref.target, drop.sticker);
  checkChildLinks(child.world, name);
  const keys = releaseViews(host, drop, panel);
  redirect(host, { keys, key, name, out: drop.destination === "host" });
}

interface Reference {
  keys: Set<string>;
  key: string;
  name: string;
  out: boolean;
}

function attached(end: JsonObject, { keys, name, out }: Reference) {
  const mounted = typeof end.key === "string" && keys.has(end.key);
  const local = end.target === name;
  if (out ? local : mounted) {
    throw new Error("Existing arrow conflicts with incoming sticker");
  }
  return out ? mounted : local;
}

function redirect(host: Host, reference: Reference) {
  const { out, key, name } = reference;
  for (const { id, side, end } of links(host.world)) {
    if (!endpoint(end) || !attached(end, reference)) {
      continue;
    }
    const path = ["parameters", side];
    if (out) {
      host.builder.set(id, [...path, "key"], undefined).set(id, [...path, "target"], name);
    } else {
      host.builder.set(id, [...path, "target"], undefined).set(id, [...path, "key"], key);
    }
  }
}
