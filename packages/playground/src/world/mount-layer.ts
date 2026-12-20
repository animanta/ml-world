// Mounted documents in the 3D room view: each mount is a panel the size of its
// space, turned and placed as the World saves it, with the mounted document's
// items standing on its front: the side toward -z in Babylon's left-handed
// view. An element that draws itself is painted on: its space on the panel and
// each item it draws on its own on a card of the item's size; other items are
// boxes. Items can be dragged across the panel's plane; the drop goes to the
// host, which routes it to the mounted document or the room.
import { MountDrag } from "./mount-drag";
import type { RoomStage, MountDrop } from "./mount-drag";

import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { placedNodes, STILL } from "@canvas-ir/world-document";
import type {
  ElementNode,
  ElementPicture,
  ElementTime,
  Mount,
  MountedElement,
  WorldPosition,
} from "@canvas-ir/world-document";
import { RecordingContext, replayDocument } from "canvas-ir";
import type { IRDocument } from "canvas-ir";

export type { MountDrop } from "./mount-drag";

/** A mount to draw: mounted, or read-only with no element. */
export interface ShownMount {
  readonly mount: Mount;
  readonly element?: MountedElement;
  readonly problem?: string;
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

  private readonly drag: MountDrag;

  private readonly scene: Scene;

  private readonly tracked: boolean;

  constructor(stage: RoomStage, drop: (drop: MountDrop) => void) {
    this.scene = stage.scene;
    this.tracked = Boolean(stage.tracked);
    this.drag = new MountDrag(stage, drop, () => this.editable);
  }

  cancelDrag() {
    this.drag.cancel();
  }

  /** Draws the mounts anew. */
  show(mounts: readonly ShownMount[], time = this.time): void {
    this.drag.clear();
    for (const part of this.parts) {
      part.dispose();
    }
    this.parts = [];

    for (const shown of mounts) {
      this.build(shown, time);
    }
  }

  private material(name: string, color: Color3, alpha = 1): StandardMaterial {
    const paint = new StandardMaterial(name, this.scene);
    paint.diffuseColor = color;
    // Some self-light, so a panel or card turned away from the room's lights still reads.
    paint.emissiveColor = color.scale(0.35);
    if (this.tracked) {
      paint.disableLighting = true;
      paint.emissiveColor = color;
    }
    paint.alpha = alpha;
    paint.backFaceCulling = false;
    this.parts.push(paint);
    return paint;
  }

  private build(shown: ShownMount, time: ElementTime): void {
    const { mount, element } = shown;
    const { entity } = mount;
    const root = new TransformNode(`mount/${entity.id}`, this.scene);
    this.parts.push(root);
    root.position.copyFrom(vector(entity.worldPosition));
    const turn = entity.worldRotation;
    if (turn && "w" in turn) {
      root.rotationQuaternion = new Quaternion(turn.x, turn.y, turn.z, turn.w).normalize();
    }
    const picture = element?.draw?.(time);
    this.panel(root, shown, picture);
    for (const node of element ? placedNodes(element.nodes(), mount.placements) : []) {
      this.item({ root, mountId: entity.id, node }, picture);
    }
  }

  private get panelColor() {
    return this.tracked ? new Color3(0.12, 0.23, 0.29) : new Color3(0.93, 0.94, 0.96);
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
      ? this.material(`${entity.id}/panel`, this.panelColor)
      : this.material(`${entity.id}/panel`, new Color3(0.6, 0.25, 0.25), 0.6);
    const drawing =
      picture?.space ?? (element ? undefined : panelLabel(problem ?? entity.kind, space));
    if (drawing) {
      this.painted(material, { name: `${entity.id}/space`, drawing, half: space });
      // Write panel depth before transparent cards. Distance sorting can hide a lower card.
      if (element) {
        material.transparencyMode = Material.MATERIAL_ALPHATEST;
      }
    }
    panel.setMaterialById(material.id);
  }

  /** Paints a drawing onto a material, keeping its own color where the drawing leaves it clear. */
  private painted(material: StandardMaterial, painting: Painting): void {
    const texture = paint(painting, this.scene);
    this.parts.push(texture);
    material.diffuseTexture = texture;
    material.emissiveTexture = texture;
    if (this.tracked) {
      material.emissiveColor = Color3.Black();
    }
    material.useAlphaFromDiffuseTexture = true;
  }

  private item(spot: Spot, picture?: ElementPicture): void {
    const drawing = picture?.nodes?.get(spot.node.id);
    const mesh = drawing ? this.card(spot, drawing) : this.box(spot);
    if (!drawing && drawnByParent(spot.node, picture)) {
      mesh.visibility = 0;
    }
    if (spot.node.move === "fixed") {
      mesh.isPickable = false;
    } else {
      this.drag.track(mesh, spot);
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
}

/** Keep hit targets for controls already painted by their parent, such as notes on a sheet. */
function drawnByParent(node: ElementNode, picture?: ElementPicture) {
  return node.move !== "free" && node.parent && picture?.nodes?.has(node.parent);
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
