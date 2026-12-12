// Mounted documents in the 3D room view: each mount is a panel the size of its
// space, turned and placed as the World saves it, with the mounted document's
// items standing on its front: the side toward -z in Babylon's left-handed view. Items can be dragged across the panel's plane; the drop
// goes to the host, which routes it to the mounted document or the room.
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { placedNodes } from "@canvas-ir/world-document";
import type {
  ElementFrame,
  ElementNode,
  Mount,
  MountedElement,
  WorldPosition,
} from "@canvas-ir/world-document";

/** A mount to draw: mounted, or read-only with no element. */
export interface ShownMount {
  readonly mount: Mount;
  readonly element?: MountedElement;
}

/** An item dropped after a drag, in its mount's frame. */
export interface MountDrop {
  readonly mountId: string;
  readonly node: ElementNode;
  readonly to: ElementFrame;
}

/** What the layer draws into: the room view's scene, its orbit camera and its canvas. */
export interface RoomStage {
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly canvas: HTMLCanvasElement;
}

interface Item {
  readonly mountId: string;
  readonly node: ElementNode;
}

interface Dragging {
  readonly mountId: string;
  readonly node: ElementNode;
  readonly mesh: AbstractMesh;
  readonly root: TransformNode;
}

const ITEM_COLORS = ["#f59e0b", "#38bdf8", "#a78bfa", "#34d399", "#f472b6", "#fb7185"];

function colorOf(id: string): Color3 {
  let hash = 0;
  for (const letter of id) {
    hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  }
  return Color3.FromHexString(ITEM_COLORS[hash % ITEM_COLORS.length] ?? "#f59e0b");
}

function vector({ x, y, z = 0 }: WorldPosition): Vector3 {
  return new Vector3(x, y, z);
}

export class MountLayer {
  private parts: (TransformNode | StandardMaterial)[] = [];

  private dragging: Dragging | null = null;

  private readonly items = new Map<AbstractMesh, Item>();

  private readonly scene: Scene;

  private readonly camera: ArcRotateCamera;

  private readonly canvas: HTMLCanvasElement;

  constructor(
    stage: RoomStage,
    private readonly drop: (drop: MountDrop) => void,
  ) {
    ({ scene: this.scene, camera: this.camera, canvas: this.canvas } = stage);
    const { canvas } = stage;
    canvas.addEventListener("pointerdown", (event) => {
      this.start(event);
    });
    canvas.addEventListener("pointermove", (event) => {
      this.follow(event);
    });
    canvas.addEventListener("pointerup", (event) => {
      this.end(event);
    });
  }

  /** Draws the mounts anew. */
  show(mounts: readonly ShownMount[]): void {
    for (const part of this.parts) {
      part.dispose();
    }
    this.parts = [];
    this.items.clear();
    for (const shown of mounts) {
      this.build(shown);
    }
  }

  private material(name: string, color: Color3, alpha = 1): StandardMaterial {
    const paint = new StandardMaterial(name, this.scene);
    paint.diffuseColor = color;
    // Some self-light, so a panel or card turned away from the room's lights still reads.
    paint.emissiveColor = color.scale(0.35);
    paint.alpha = alpha;
    paint.backFaceCulling = false;
    this.parts.push(paint);
    return paint;
  }

  private build({ mount, element }: ShownMount): void {
    const { entity } = mount;
    const root = new TransformNode(`mount/${entity.id}`, this.scene);
    this.parts.push(root);
    root.position.copyFrom(vector(entity.worldPosition));
    const turn = entity.worldRotation;
    if (turn && "w" in turn) {
      root.rotationQuaternion = new Quaternion(turn.x, turn.y, turn.z, turn.w).normalize();
    }
    const space = element?.space() ?? { x: 0.2, y: 0.15 };
    const panel = CreatePlane(
      entity.id,
      { width: Math.max(space.x * 2, 0.01), height: Math.max(space.y * 2, 0.01) },
      this.scene,
    );
    panel.parent = root;
    panel.position.z = 0.002;
    const paint = element
      ? this.material(`${entity.id}/panel`, new Color3(0.93, 0.94, 0.96))
      : this.material(`${entity.id}/panel`, new Color3(0.6, 0.25, 0.25), 0.6);
    panel.setMaterialById(paint.id);
    if (element) {
      for (const node of placedNodes(element.nodes(), mount.placements)) {
        this.item(root, entity.id, node);
      }
    }
  }

  private item(root: TransformNode, mountId: string, node: ElementNode): void {
    const box = CreateBox(
      `${mountId}/${node.id}`,
      {
        width: Math.max(node.extent.x * 2, 0.005),
        height: Math.max(node.extent.y * 2, 0.005),
        depth: Math.max((node.extent.z ?? 0) * 2, 0.01),
      },
      this.scene,
    );
    box.parent = root;
    box.position.copyFrom(vector(node.position));
    box.position.z -= 0.006;
    box.setMaterialById(this.material(`${mountId}/${node.id}/paint`, colorOf(node.id)).id);
    if (node.move === "fixed") {
      box.isPickable = false;
    } else {
      this.items.set(box, { mountId, node });
    }
  }

  private point(event: PointerEvent): [number, number] {
    const rectangle = this.canvas.getBoundingClientRect();
    const scale = this.scene.getEngine().getRenderWidth() / rectangle.width;
    return [(event.clientX - rectangle.left) * scale, (event.clientY - rectangle.top) * scale];
  }

  private start(event: PointerEvent): void {
    const [x, y] = this.point(event);
    const hit = this.scene.pick(x, y, (mesh) => this.items.has(mesh));
    const mesh = hit.pickedMesh;
    const item = mesh ? this.items.get(mesh) : undefined;
    if (!mesh || !item || !(mesh.parent instanceof TransformNode)) {
      return;
    }
    this.camera.detachControl();
    this.canvas.setPointerCapture(event.pointerId);
    this.dragging = { ...item, mesh, root: mesh.parent };
  }

  /** Where the pointer meets the dragged item's mount plane, in the mount's frame. */
  private onPlane(event: PointerEvent, root: TransformNode): Vector3 | undefined {
    const [x, y] = this.point(event);
    const ray = this.scene.createPickingRay(x, y, Matrix.Identity(), this.camera);
    const world = root.getWorldMatrix();
    const normal = Vector3.TransformNormal(Vector3.Forward(), world).normalize();
    const facing = Vector3.Dot(ray.direction, normal);
    if (Math.abs(facing) < 1e-6) {
      return undefined;
    }
    const distance = Vector3.Dot(root.getAbsolutePosition().subtract(ray.origin), normal) / facing;
    const hit = ray.origin.add(ray.direction.scale(distance));
    return Vector3.TransformCoordinates(hit, Matrix.Invert(world));
  }

  private follow(event: PointerEvent): void {
    const dragging = this.dragging;
    const at = dragging && this.onPlane(event, dragging.root);
    if (dragging && at) {
      dragging.mesh.position.x = at.x;
      dragging.mesh.position.y = at.y;
    }
  }

  private end(event: PointerEvent): void {
    const dragging = this.dragging;
    if (!dragging) {
      return;
    }
    this.dragging = null;
    this.canvas.releasePointerCapture(event.pointerId);
    this.camera.attachControl(this.canvas, true);
    const { x, y } = dragging.mesh.position;
    const z = dragging.node.position.z ?? 0;
    this.drop({ mountId: dragging.mountId, node: dragging.node, to: { position: { x, y, z } } });
  }
}
