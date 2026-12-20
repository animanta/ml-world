import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { ElementFrame, ElementNode } from "@canvas-ir/world-document";

export interface MountDrop {
  readonly mountId: string;
  readonly node: ElementNode;
  readonly to: ElementFrame;
}

export interface RoomStage {
  readonly scene: Scene;
  readonly camera: Camera;
  readonly tracked?: boolean;
  readonly canvas: HTMLCanvasElement;
}

interface Item {
  readonly root: TransformNode;
  readonly mountId: string;
  readonly node: ElementNode;
}

type Pointer = number | "hand";

type Pixel = [number, number];

interface Dragging extends Item {
  readonly pointer: Pointer;
  readonly mesh: AbstractMesh;
  readonly camera: Camera;
  readonly start: Vector3;
  readonly visibility: number;
}

export class MountDrag {
  private readonly items = new Map<AbstractMesh, Item>();

  private active: Dragging | undefined;

  constructor(
    private readonly stage: RoomStage,
    private readonly drop: (drop: MountDrop) => void,
    private readonly editable: () => boolean,
  ) {
    const { canvas } = stage;
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        this.begin(event.pointerId, this.point(event));
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      if (this.active?.pointer === event.pointerId) {
        this.follow(event.pointerId, this.point(event));
      }
    });
    canvas.addEventListener("pointerup", (event) => {
      this.end(event.pointerId);
    });
    for (const type of ["pointercancel", "lostpointercapture"] as const) {
      canvas.addEventListener(type, (event) => {
        if (this.active?.pointer === event.pointerId) {
          this.cancel();
        }
      });
    }
  }

  track(mesh: AbstractMesh, item: Item) {
    this.items.set(mesh, item);
  }

  clear() {
    this.cancel();
    this.items.clear();
  }

  private point(event: PointerEvent): [number, number] {
    const rect = this.stage.canvas.getBoundingClientRect();
    const engine = this.stage.scene.getEngine();
    return [
      ((event.clientX - rect.left) * engine.getRenderWidth()) / rect.width,
      ((event.clientY - rect.top) * engine.getRenderHeight()) / rect.height,
    ];
  }

  begin(pointer: Pointer, point: Pixel) {
    if (this.active || !this.editable()) {
      return;
    }
    const { scene, canvas } = this.stage;
    const [x, y] = point;
    const mesh = scene.pick(x, y, (candidate) => this.items.has(candidate)).pickedMesh;
    if (!mesh) {
      return;
    }
    const item = this.items.get(mesh);
    if (!item) {
      return;
    }
    const start = this.onPlane(point, item.root);
    if (!start) {
      return;
    }
    const camera = this.activeCamera();
    if (!this.stage.tracked) {
      camera.detachControl();
    }
    if (pointer !== "hand") {
      canvas.setPointerCapture(pointer);
    }
    this.active = {
      ...item,
      mesh,
      start,
      pointer,
      camera,
      visibility: mesh.visibility,
    };
    return item.node.id;
  }

  private activeCamera() {
    return this.stage.scene.activeCamera ?? this.stage.camera;
  }

  private onPlane(point: Pixel, root: TransformNode) {
    const [x, y] = point;
    const { scene } = this.stage;
    const ray = scene.createPickingRay(x, y, Matrix.Identity(), this.activeCamera());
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

  follow(pointer: Pointer, point: Pixel) {
    const drag = this.active;
    if (!drag || drag.pointer !== pointer) {
      return;
    }
    const at = this.onPlane(point, drag.root);
    if (!at) {
      return;
    }
    drag.mesh.visibility = drag.visibility || 0.55;
    const { position } = drag.node;
    drag.mesh.position.x = position.x + (at.x - drag.start.x);
    drag.mesh.position.y = position.y + (at.y - drag.start.y);
  }

  cancel(pointer?: Pointer) {
    const drag = this.active;
    if (!drag || (pointer !== undefined && drag.pointer !== pointer)) {
      return;
    }
    this.active = undefined;
    drag.mesh.visibility = drag.visibility;
    drag.mesh.position.x = drag.node.position.x;
    drag.mesh.position.y = drag.node.position.y;
    const { canvas, scene } = this.stage;
    if (drag.pointer !== "hand" && canvas.hasPointerCapture(drag.pointer)) {
      canvas.releasePointerCapture(drag.pointer);
    }
    if (!this.stage.tracked && scene.activeCamera === drag.camera) {
      drag.camera.attachControl(true);
    }
  }

  end(pointer: Pointer) {
    const drag = this.active;
    if (!drag || drag.pointer !== pointer) {
      return;
    }
    const { x, y } = drag.mesh.position;
    const { mountId, node, camera } = drag;
    this.cancel();
    if (!this.editable() || camera !== this.stage.scene.activeCamera) {
      return;
    }
    if (x === node.position.x && y === node.position.y) {
      return;
    }
    const position = { x, y, z: node.position.z ?? 0 };
    this.drop({ mountId, node, to: { position } });
  }
}
