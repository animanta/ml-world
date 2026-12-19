import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { buildRoom, disposeRoom, moveRoom } from "@canvas-ir/world-example/room-babylon";
import type { BuiltRoom } from "@canvas-ir/world-example/room-babylon";
import { daylightAt } from "./daylight";
import type { LightingBoard } from "./model";

/** The room's sky lights with their authored intensities, which the hour scales. */
function skyLights(room: BuiltRoom): Map<HemisphericLight, number> {
  const sky = new Map<HemisphericLight, number>();
  for (const light of room.lights.values()) {
    if (light instanceof HemisphericLight) {
      sky.set(light, light.intensity);
    }
  }
  return sky;
}

export class LightingScene {
  private readonly engine: Engine;

  private readonly scene: Scene;

  private built: {
    board: LightingBoard;
    room: BuiltRoom;
    sky: Map<HemisphericLight, number>;
  } | null = null;

  /** The sun, which follows the board's hour; the viewer adds it, the World keeps the hour. */
  private readonly sun: DirectionalLight;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.035, 0.06, 0.08, 1);
    this.scene.activeCamera = new ArcRotateCamera(
      "review",
      -Math.PI / 2,
      Math.PI / 3.3,
      9.5,
      new Vector3(0, 0, 0),
      this.scene,
    );
    this.sun = new DirectionalLight("sun", new Vector3(0, -1, 0), this.scene);
  }

  /** The board's meshes and lights, built again when another board is opened and moved when it is edited. */
  private roomOf(board: LightingBoard): BuiltRoom {
    if (this.built?.board !== board) {
      if (this.built) {
        disposeRoom(this.built.room);
      }
      const room = buildRoom(this.scene, board.room, board.resources);
      this.built = { board, room, sky: skyLights(room) };
      this.scene.executeWhenReady(() => {
        this.draw();
        this.canvas.dataset.ready = "true";
      });
    }
    moveRoom(this.built.room, board.room);
    return this.built.room;
  }

  draw(): void {
    this.scene.render();
  }

  show(board: LightingBoard, enabled: boolean): void {
    const room = this.roomOf(board);
    for (const light of room.lights.values()) {
      if (light instanceof PointLight) {
        light.setEnabled(enabled);
      }
    }
    this.light(board.hour);
    this.draw();
  }

  previewHour(hour: number): void {
    this.light(hour);
    this.draw();
  }

  /** Lights the room for an hour: the sun, the sky's share, the background and the baked floor. */
  private light(hour: number): void {
    const day = daylightAt(hour);
    this.sun.direction.set(day.direction.x, day.direction.y, day.direction.z);
    this.sun.diffuse = new Color3(...day.sunColor);
    this.sun.intensity = day.sunIntensity;
    this.scene.clearColor = new Color4(...day.background, 1);
    for (const [light, authored] of this.built?.sky ?? []) {
      light.intensity = authored * day.sky;
    }
    const floor = this.built?.room.meshes.get("floor")?.material;
    if (floor instanceof StandardMaterial && floor.emissiveTexture) {
      floor.emissiveTexture.level = day.bake;
    }
  }

  previewLamp(x: number): void {
    this.preview("lamp", x);
  }

  previewPiece(x: number): void {
    this.preview("piece", x);
  }

  private preview(id: string, x: number): void {
    const node = this.built?.room.meshes.get(id) ?? this.built?.room.lights.get(id);
    if (node && "position" in node) {
      node.position.x = x;
    }
    this.draw();
  }

  resize(): void {
    this.engine.resize();
    this.draw();
  }

  dispose(): void {
    this.scene.dispose();
    this.engine.dispose();
  }
}
