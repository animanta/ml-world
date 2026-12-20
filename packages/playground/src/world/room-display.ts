import { movieScreen } from "./screen-source";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Room } from "@canvas-ir/world-example/room";
import { componentStatus } from "@canvas-ir/world-document";
import type { WorldSnapshot, WorldEntity } from "@canvas-ir/world-document";
import { lightV1, meshV1, surfaceV1 } from "@canvas-ir/world-example/room";
import { bodyV12 } from "@canvas-ir/world-example/body";
import { place } from "@canvas-ir/world-example/room-babylon";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

/** Unavailable packages cannot supply a mesh or a collider. Live mounts have their own layer. */
export function roomContents(world: WorldSnapshot) {
  const states = componentStatus(world, [meshV1, lightV1, surfaceV1, bodyV12, movieScreen]);
  const entities = new Map(world.entities);
  const missing: WorldEntity[] = [];
  for (const [id, status] of states) {
    if (status.state === "supported") {
      continue;
    }
    const entity = entities.get(id);
    entities.delete(id);
    if (entity?.extent && !entity.documentId && entity.kind !== "body") {
      missing.push(entity);
    }
  }
  return { visible: { ...world, entities }, missing };
}

function placeholder(scene: Scene, entity: WorldEntity) {
  const { x, y, z = 0 } = entity.extent ?? { x: 0, y: 0 };
  const name = "placeholder/" + entity.id;
  const mesh = CreateBox(
    name,
    { width: Math.max(2 * x, 0.01), height: Math.max(2 * y, 0.01), depth: Math.max(2 * z, 0.01) },
    scene,
  );
  const texture = new DynamicTexture(name, { width: 512, height: 256 }, scene, false);
  const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(0, 0, 512, 256);
  ctx.font = "32px sans-serif";
  ctx.fillStyle = "#334155";
  ctx.textAlign = "center";
  ctx.fillText(entity.kind, 256, 116, 480);
  ctx.fillText("Read-only", 256, 163, 480);
  texture.update();
  const material = new StandardMaterial(name, scene);
  material.emissiveTexture = texture;
  material.disableLighting = true;
  mesh.setMaterialById(material.id);
  mesh.isPickable = false;
  mesh.checkCollisions = true;
  place(mesh, entity);
  return mesh;
}

export class RoomPlaceholders {
  private meshes: Mesh[] = [];

  private key = "";

  show(scene: Scene, missing: readonly WorldEntity[]) {
    const key = JSON.stringify(
      missing.map(({ id, kind, extent, worldPosition, worldRotation }) => [
        id,
        kind,
        extent,
        worldPosition,
        worldRotation,
      ]),
    );
    if (key === this.key) {
      return;
    }
    this.key = key;
    for (const mesh of this.meshes) {
      mesh.dispose(false, true);
    }
    this.meshes = missing.map((entity) => placeholder(scene, entity));
  }
}

export function roomSurfaces(scene: Scene, room: Room) {
  return new Map(
    room.surfaces.map(({ entity, value }) => {
      const panel = CreatePlane(entity.id, { width: value.width, height: value.height }, scene);
      const material = new StandardMaterial(`${entity.id}/screen`, scene);
      material.diffuseColor = new Color3(0.93, 0.94, 0.96);
      material.backFaceCulling = false;
      panel.setMaterialById(material.id);
      place(panel, entity);
      return [entity.id, panel];
    }),
  );
}
