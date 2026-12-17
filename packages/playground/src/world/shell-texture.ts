import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";

// Only the selected mesh sees the temporary material. Never change the authored surface.
export function previewTexture(mesh: Mesh | undefined, image: HTMLImageElement) {
  if (!mesh || !(mesh.material instanceof StandardMaterial)) {
    return () => {};
  }
  const previous = mesh.material;
  const scene = mesh.getScene();
  const material = new StandardMaterial("preview", scene);
  const texture = new DynamicTexture("preview", 1024, scene, false);
  texture.getContext().drawImage(image, 0, 0, 1024, 1024);
  texture.update();
  material.diffuseTexture = texture;
  mesh.setMaterialById(material.id);
  return () => {
    if (!mesh.isDisposed() && mesh.material === material) {
      mesh.setMaterialById(previous.id);
    }
    material.dispose();
    texture.dispose();
  };
}
