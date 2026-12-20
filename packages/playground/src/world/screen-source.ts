import {
  insertEntity,
  matchesPin,
  moveEntity,
  pinComponent,
  removeEntity,
  turnEntity,
} from "@canvas-ir/world-document";
import type {
  WorldPosition,
  WorldRotation,
  WorldSnapshot,
  WorldEntity,
  WorldResource,
} from "@canvas-ir/world-document";
import type { ChangeBuilder, Table } from "ml-collab-codec";
import type { Material } from "./shell-sdk";
import { materialDigest } from "./room-performers";

export const movieScreen = {
  name: "world.movie-screen",
  declaration: "1.0.0",
  implementation: "1.0.0",
};

const screen = "cinema/screen";

const pin = "cinema/player";

const resource = "cinema/movie";

const mapping = { start: 0, rate: 1, loop: true };

type Spot = { position: WorldPosition; rotation: WorldRotation };

export function checkMovie(file: Material) {
  if (
    file.mediaType !== "video/mp4" ||
    !/^[-\w]{1,128}$/u.test(file.fileId) ||
    !/^[a-f0-9]{64}$/u.test(file.sha256) ||
    !Number.isSafeInteger(file.size) ||
    file.size < 1
  ) {
    throw new Error("Choose an MP4 from Materials.");
  }
}

function properties(file: Material) {
  checkMovie(file);
  return {
    uri: "urn:sha256:" + file.sha256,
    type: file.mediaType,
    digest: materialDigest(file),
    revision: file.sha256,
    shellAsset: { ...file },
  };
}

function supported(value: WorldEntity["parameters"]) {
  return value?.start === 0 && value.rate === 1 && value.loop === true;
}

function bound(world: WorldSnapshot) {
  const component = world.components.get(pin);
  const entity = world.entities.get(screen);
  if (!entity) {
    return undefined;
  }
  const value = entity.parameters;
  if (
    !component ||
    !matchesPin(component, movieScreen) ||
    entity.componentId !== pin ||
    entity.resourceId !== resource ||
    !supported(value)
  ) {
    throw new Error("Unsupported screen");
  }
  return entity;
}

export function savedScreen(world: WorldSnapshot, table: Table) {
  const entity = bound(world);
  if (!entity) {
    return undefined;
  }
  const file = table.get(resource)?.props.shellAsset as unknown as Material | undefined;
  const entry = world.resourceEntries.get(resource);
  if (!file || !entry) {
    throw new Error("Missing movie");
  }
  verify(entry, file);
  return { entity, file };
}

function verify(entry: WorldResource, file: Material) {
  const expected = properties(file);
  if (
    entry.uri !== expected.uri ||
    entry.digest !== expected.digest ||
    entry.revision !== expected.revision ||
    entry.type !== expected.type
  ) {
    throw new Error("Movie version changed");
  }
}

export function addScreen(builder: ChangeBuilder, file: Material, spot: Spot) {
  pinComponent(builder, pin, movieScreen);
  builder.insertNode("$root", builder.read("$root")?.children.length ?? 0, {
    tag: "resource",
    id: resource,
    props: properties(file),
  });
  insertEntity(builder, {
    id: screen,
    component: pin,
    kind: "screen",
    resource,
    ...spot,
    extent: { x: 1.2, y: 0.675 },
    parameters: mapping,
  });
}

export function changeScreen(
  builder: ChangeBuilder,
  previous: Material,
  change: Material | Spot | "remove",
) {
  const active = builder.read(resource)?.props.shellAsset as unknown as Material | undefined;
  if (active?.fileId !== previous.fileId || active.sha256 !== previous.sha256) {
    throw new Error("Movie changed");
  }
  if (change === "remove") {
    removeEntity(builder, screen);
    builder.deleteNode(resource);
    builder.deleteNode(pin);
  } else if ("position" in change) {
    moveEntity(builder, screen, change.position);
    turnEntity(builder, screen, change.rotation);
  } else {
    for (const [key, value] of Object.entries(properties(change))) {
      builder.set(resource, key, value);
    }
  }
}
