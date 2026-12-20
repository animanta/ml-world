import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { place } from "@canvas-ir/world-example/room-babylon";
import type { WorldEntity } from "@canvas-ir/world-document";

const width = 1280;

const height = 720;

export function surface(scene: Scene, entity: WorldEntity) {
  const name = entity.id;
  const plane = CreatePlane(name, { width: 2.4, height: 1.35 }, scene);
  place(plane, entity);
  plane.isPickable = false;
  const material = new StandardMaterial(name, scene);
  const texture = new DynamicTexture(name, { width, height }, scene, false);
  material.emissiveTexture = texture;
  material.disableLighting = true;
  plane.setMaterialById(material.id);
  const context = texture.getContext() as unknown as CanvasRenderingContext2D;
  function draw(frame: HTMLVideoElement | string) {
    context.fillStyle = "#0e1420";
    context.fillRect(0, 0, width, height);
    if (typeof frame === "string") {
      context.fillStyle = "white";
      context.font = "44px system-ui";
      context.textAlign = "center";
      context.fillText(frame, width / 2, height / 2);
    } else {
      const scale = Math.min(width / frame.videoWidth, height / frame.videoHeight);
      const w = frame.videoWidth * scale;
      const h = frame.videoHeight * scale;
      context.drawImage(frame, (width - w) / 2, (height - h) / 2, w, h);
    }
    texture.update();
  }
  draw("Loading movie…");
  return { draw, plane };
}
