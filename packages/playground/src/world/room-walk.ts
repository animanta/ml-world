// Walking through a room World in the Animanta editor: a first-person camera
// at eye height that bumps into the room's pieces and stands on the floor.
// It uses Babylon's own collisions, so it needs no physics engine. Walking
// writes nothing to the World; Stop goes back to the orbit view.
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import "@babylonjs/core/Collisions/collisionCoordinator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Scene } from "@babylonjs/core/scene";
import type { WorldPosition, WorldSnapshot } from "@canvas-ir/world-document";

/** How high a person's eyes are above the floor, in meters. */
export const EYE_HEIGHT = 1.6;

/** Where someone stands and the point they look at. */
export interface Eye {
  readonly position: Vector3;
  readonly target: Vector3;
}

/** The view a walk runs in: its scene, the orbit camera it replaces, and the canvas that takes keys. */
export interface WalkStage {
  readonly scene: Scene;
  readonly orbit: ArcRotateCamera;
  readonly canvas: HTMLCanvasElement;
}

const KEYS = { up: 87, down: 83, left: 65, right: 68 } as const;

function vector(position: WorldPosition): Vector3 {
  return new Vector3(position.x, position.y, position.z ?? 0);
}

/** The World's start view: its default camera and the entity that camera looks at. */
export function startOf(world: WorldSnapshot, cameraId = world.defaultCameraId): Eye | undefined {
  const camera = world.cameras.get(cameraId ?? "");
  const target = world.entities.get(camera?.targetId ?? "");
  if (!camera || !target) {
    return undefined;
  }
  return { position: vector(camera.worldPosition), target: vector(target.worldPosition) };
}

export class RoomWalk {
  private camera: UniversalCamera | null = null;

  private guard: Observer<Scene> | null = null;

  constructor(private readonly stage: WalkStage) {}

  get walking(): boolean {
    return this.camera !== null;
  }

  /** Where the walker's eyes are and the way they look, while walking. */
  get eye(): { readonly position: Vector3; readonly forward: Vector3 } | undefined {
    const camera = this.camera;
    return camera
      ? { position: camera.position.clone(), forward: camera.getDirection(Vector3.Forward()) }
      : undefined;
  }

  /** Starts walking from `from`: arrow keys or WASD move, dragging looks around. */
  start(from: Eye): void {
    if (this.camera) {
      return;
    }
    const { scene, orbit, canvas } = this.stage;
    scene.collisionsEnabled = true;
    scene.gravity = new Vector3(0, -0.2, 0);
    const camera = new UniversalCamera("view/walk", from.position.clone(), scene);
    camera.setTarget(from.target);
    camera.ellipsoid = new Vector3(0.25, EYE_HEIGHT / 2, 0.25);
    camera.checkCollisions = true;
    camera.applyGravity = true;
    camera.minZ = 0.05;
    camera.speed = 0.08;
    camera.angularSensibility = 2500;
    camera.keysUp.push(KEYS.up);
    camera.keysDown.push(KEYS.down);
    camera.keysLeft.push(KEYS.left);
    camera.keysRight.push(KEYS.right);
    orbit.detachControl();
    camera.attachControl(true);
    scene.activeCamera = camera;
    this.camera = camera;
    // Someone who walks off the edge of the floor comes back to where they began.
    this.guard = scene.onBeforeRenderObservable.add(() => {
      if (camera.position.y < -10) {
        camera.position.copyFrom(from.position);
      }
    });
    canvas.tabIndex = 0;
    canvas.focus();
  }

  /** Stops walking and goes back to the orbit view. */
  stop(): void {
    const { scene, orbit } = this.stage;
    this.guard?.remove();
    this.guard = null;
    this.camera?.dispose();
    this.camera = null;
    scene.activeCamera = orbit;
    orbit.attachControl(true);
  }
}
