// Mounted documents in the 3D room view: each mount is a panel the size of its
// space, turned and placed as the World saves it, with the mounted document's
// items standing on its front: the side toward -z in Babylon's left-handed
// view. An element that draws itself is painted on: its space on the panel and
// each item it draws on its own on a card of the item's size; other items are
// boxes. Items can be dragged across the panel's plane; the drop goes to the
// host, which routes it to the mounted document or the room.
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { placedNodes, STILL } from "@canvas-ir/world-document";
import type {
  ElementFrame,
  ElementNode,
  ElementPicture,
  ElementTime,
  Mount,
  MountedElement,
  WorldPosition,
} from "@canvas-ir/world-document";
import { RecordingContext, replayDocument } from "canvas-ir";
import type { IRDocument } from "canvas-ir";

/** A mount to draw: mounted, or read-only with no element. */
export interface ShownMount {
  readonly mount: Mount;
  readonly element?: MountedElement;
  readonly problem?: string;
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

/** Pixels along the longer side of a painted panel or card. */
const PAINT_PIXELS = 1024;

/** A drawing to paint: its half-size around its origin, with y down as Canvas IR draws. */
interface Painting {
  readonly name: string;
  readonly drawing: IRDocument;
  readonly half: WorldPosition;
}

/** One item of one mount, standing on the mount's panel. */
interface Spot {
  readonly root: TransformNode;
  readonly mountId: string;
  readonly node: ElementNode;
}

function paint({ name, drawing, half }: Painting, scene: Scene): DynamicTexture {
  const perUnit = PAINT_PIXELS / 2 / Math.max(half.x, half.y, 1e-6);
  const width = Math.max(Math.ceil(half.x * 2 * perUnit), 1);
  const height = Math.max(Math.ceil(half.y * 2 * perUnit), 1);
  const texture = new DynamicTexture(name, { width, height }, scene, true);
  texture.hasAlpha = true;
  const context = texture.getContext();
  context.clearRect(0, 0, width, height);
  replayDocument(context as unknown as CanvasRenderingContext2D, drawing, {
    view: { a: perUnit, b: 0, c: 0, d: perUnit, e: width / 2, f: height / 2 },
  });
  texture.update();
  return texture;
}

export class MountLayer {
  private parts: (TransformNode | StandardMaterial | DynamicTexture)[] = [];

  /** Where the host's playback stands; mounts are drawn at this time. */
  time: ElementTime = STILL;

  /** Whether items can be dragged: on in edit mode, off when presenting. */
  editable = true;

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

  private build(shown: ShownMount): void {
    const { mount, element } = shown;
    const { entity } = mount;
    const root = new TransformNode(`mount/${entity.id}`, this.scene);
    this.parts.push(root);
    root.position.copyFrom(vector(entity.worldPosition));
    const turn = entity.worldRotation;
    if (turn && "w" in turn) {
      root.rotationQuaternion = new Quaternion(turn.x, turn.y, turn.z, turn.w).normalize();
    }
    const picture = element?.draw?.(this.time);
    this.panel(root, shown, picture);
    for (const node of element ? placedNodes(element.nodes(), mount.placements) : []) {
      this.item({ root, mountId: entity.id, node }, picture);
    }
  }

  /** The mount's panel: its space painted on when the element draws it; dimmed red when nothing mounted. */
  private panel(
    root: TransformNode,
    { mount, element, problem }: ShownMount,
    picture?: ElementPicture,
  ): void {
    const { entity } = mount;
    const space = panelSize(mount, element);
    const panel = CreatePlane(
      entity.id,
      { width: Math.max(space.x * 2, 0.01), height: Math.max(space.y * 2, 0.01) },
      this.scene,
    );
    panel.parent = root;
    panel.position.z = 0.002;
    const material = element
      ? this.material(`${entity.id}/panel`, new Color3(0.93, 0.94, 0.96))
      : this.material(`${entity.id}/panel`, new Color3(0.6, 0.25, 0.25), 0.6);
    const drawing =
      picture?.space ?? (element ? undefined : panelLabel(problem ?? entity.kind, space));
    if (drawing) {
      this.painted(material, { name: `${entity.id}/space`, drawing, half: space });
    }
    panel.setMaterialById(material.id);
  }

  /** Paints a drawing onto a material, keeping its own color where the drawing leaves it clear. */
  private painted(material: StandardMaterial, painting: Painting): void {
    const texture = paint(painting, this.scene);
    this.parts.push(texture);
    material.diffuseTexture = texture;
    material.emissiveTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
  }

  private item(spot: Spot, picture?: ElementPicture): void {
    const drawing = picture?.nodes?.get(spot.node.id);
    const mesh = drawing ? this.card(spot, drawing) : this.box(spot);
    if (spot.node.move === "fixed") {
      mesh.isPickable = false;
    } else {
      this.items.set(mesh, { mountId: spot.mountId, node: spot.node });
    }
  }

  /** An item the element draws on its own: a flat card of its size, just in front of the panel, turned with it. */
  private card({ root, mountId, node }: Spot, drawing: IRDocument): AbstractMesh {
    const plane = CreatePlane(
      `${mountId}/${node.id}`,
      { width: Math.max(node.extent.x * 2, 0.005), height: Math.max(node.extent.y * 2, 0.005) },
      this.scene,
    );
    plane.parent = root;
    plane.position.copyFrom(vector(node.position));
    plane.position.z -= 0.004;
    const turn = node.rotation;
    if (turn && "w" in turn) {
      plane.rotationQuaternion = new Quaternion(turn.x, turn.y, turn.z, turn.w).normalize();
    } else if (turn) {
      plane.rotation.z = turn.angle;
    }
    const material = this.material(`${mountId}/${node.id}/paint`, Color3.White());
    this.painted(material, { name: `${mountId}/${node.id}/drawing`, drawing, half: node.extent });
    plane.setMaterialById(material.id);
    return plane;
  }

  private box({ root, mountId, node }: Spot): AbstractMesh {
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
    return box;
  }

  private point(event: PointerEvent): [number, number] {
    const rectangle = this.canvas.getBoundingClientRect();
    const scale = this.scene.getEngine().getRenderWidth() / rectangle.width;
    return [(event.clientX - rectangle.left) * scale, (event.clientY - rectangle.top) * scale];
  }

  private start(event: PointerEvent): void {
    if (!this.editable) {
      return;
    }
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

function panelLabel(label: string, half: WorldPosition) {
  const ctx = new RecordingContext();
  const scale = Math.max(0.0001, Math.min(half.x / 200, half.y / 30));
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "18px sans-serif";
  ctx.fillText(label, 0, 0, 380);
  return ctx.getDocument();
}

function panelSize(mount: Mount, element?: MountedElement) {
  return element?.space() ?? mount.entity.extent ?? { x: 0.2, y: 0.15 };
}
