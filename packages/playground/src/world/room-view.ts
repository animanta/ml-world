// The 3D view of a room World (meshes, lights and surfaces) for the Animanta
// editor: Babylon.js draws what `roomOf` reads, an orbit camera looks around
// it, and a click picks the entity under the pointer. Edits that only move
// things move what is built; anything else rebuilds the room.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import "@babylonjs/core/Culling/ray";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import type { WorldPosition, WorldRotation, WorldSnapshot } from "@canvas-ir/world-document";
import { roomOf } from "@canvas-ir/world-example/room";
import type { Room } from "@canvas-ir/world-example/room";
import { buildRoom, disposeRoom, moveRoom, place } from "@canvas-ir/world-example/room-babylon";
import type { BuiltRoom } from "@canvas-ir/world-example/room-babylon";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { bodiesOf } from "@canvas-ir/world-example/body";
import { addBodies } from "@canvas-ir/world-example/room-babylon";
import { loadHavok } from "./havok-source";
import { MountLayer } from "./mount-layer";
import type { MountDrop } from "./mount-layer";
import { EYE_HEIGHT, RoomWalk, startOf } from "./room-walk";
import type { Eye } from "./room-walk";

function shapeKey(room: Room): string {
  const parts = [...room.meshes, ...room.lights, ...room.surfaces];
  return JSON.stringify(parts.map(({ entity }) => [entity.id, entity.parameters]));
}

export class RoomView {
  readonly element = document.createElement("canvas");

  private readonly engine: Engine;

  private readonly scene: Scene;

  private readonly highlight: HighlightLayer;

  private built: BuiltRoom | null = null;

  private surfaces = new Map<string, Mesh>();

  private shape = "";

  private readonly camera: ArcRotateCamera;

  /** What the room is running while it plays: each body, and the floor they land on. */
  private running: PhysicsAggregate[] | null = null;

  private readonly walker: RoomWalk;

  /** Light for a room that has none of its own yet, so its pieces can be seen; it is not saved. */
  private readonly fill: HemisphericLight;

  constructor() {
    this.element.width = 960;
    this.element.height = 600;
    this.element.setAttribute("aria-label", "3D view of the World");
    this.engine = new Engine(this.element, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.08, 0.09, 0.11, 1);
    this.fill = new HemisphericLight("view/fill", new Vector3(0.3, 1, -0.4), this.scene);
    this.fill.intensity = 0.9;
    const camera = new ArcRotateCamera(
      "orbit",
      -Math.PI / 2.4,
      1.05,
      9,
      new Vector3(0, 0.8, 0),
      this.scene,
    );
    camera.lowerRadiusLimit = 1;
    camera.upperRadiusLimit = 60;
    camera.wheelDeltaPercentage = 0.02;
    camera.attachControl(this.element, true);
    this.camera = camera;
    this.walker = new RoomWalk({ scene: this.scene, orbit: camera, canvas: this.element });
    this.highlight = new HighlightLayer("selected", this.scene);
    this.floor();
    this.engine.runRenderLoop(() => {
      this.scene.render();
    });
  }

  /** Wait for the scene materials to compile and a complete frame to render. */
  afterFirstFrame(ready: () => void): void {
    this.scene.executeWhenReady(() => {
      // Shell may suspend the normal animation loop until it sees the first frame.
      this.scene.render();
      ready();
    });
  }

  /** Matches the drawing size to the size the page gives the canvas. */
  resize(): void {
    this.engine.resize();
  }

  /** The meshes in the view, by entity ID. */
  get meshes(): ReadonlyMap<string, Mesh> {
    return new Map([...(this.built?.meshes ?? []), ...this.surfaces]);
  }

  /** Whether the room is playing: its bodies fall, collide and can be pushed. Nothing is saved while it plays. */
  get playing(): boolean {
    return this.running !== null;
  }

  /** Whether someone is walking through the room at eye height. */
  get walking(): boolean {
    return this.walker.walking;
  }

  /** Where the walker stands and looks, while walking. */
  get eye(): RoomWalk["eye"] {
    return this.walker.eye;
  }

  /**
   * Where to stand something new so the viewer faces it: two meters ahead
   * while walking, else three ahead of the orbit camera; upright at 1.3 m, turned so
   * its front (the side toward -z) faces the viewer.
   */
  facingSpot(): { position: WorldPosition; rotation: WorldRotation } {
    const eye = this.walker.eye ?? {
      position: this.camera.position.clone(),
      forward: this.camera.getDirection(Vector3.Forward()),
    };
    const flat = new Vector3(eye.forward.x, 0, eye.forward.z);
    if (flat.lengthSquared() < 1e-6) {
      flat.set(0, 0, 1);
    }
    flat.normalize();
    const at = eye.position.add(flat.scale(this.walker.walking ? 2 : 3));
    const half = Math.atan2(flat.x, flat.z) / 2;
    return {
      position: { x: at.x, y: 1.3, z: at.z },
      rotation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) },
    };
  }

  /** Starts or stops walking: from the World's start view if it has one, else from where the orbit looks. */
  walk(world: WorldSnapshot): void {
    if (this.walker.walking) {
      this.walker.stop();
      return;
    }
    const { position, target } = this.camera;
    const standing = new Vector3(position.x, EYE_HEIGHT, position.z);
    this.walker.start(startOf(world) ?? { position: standing, target: target.clone() });
  }

  /** Plays the room from where its pieces stand: pieces that move fall onto the floor and each other. */
  async play(world: WorldSnapshot): Promise<void> {
    if (this.running || !this.built) {
      return;
    }
    const engine = await loadHavok();
    this.scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, engine));
    // The floor the grid shows, solid only while playing: a thin slab under y = 0.
    const slab = CreateBox("view/floor-slab", { width: 20, height: 0.2, depth: 20 }, this.scene);
    slab.position.y = -0.1;
    slab.isVisible = false;
    slab.isPickable = false;
    const floor = new PhysicsAggregate(
      slab,
      PhysicsShapeType.BOX,
      { mass: 0, friction: 0.6, restitution: 0.1 },
      this.scene,
    );
    this.running = [floor, ...addBodies(this.scene, this.built, bodiesOf(world))];
  }

  /** Stops playing and puts every piece back where the World has it. */
  stop(world: WorldSnapshot, selectedId: string): void {
    for (const aggregate of this.running ?? []) {
      aggregate.dispose();
    }
    this.scene.getMeshById("view/floor-slab")?.dispose();
    this.running = null;
    this.scene.disablePhysicsEngine();
    this.shape = "";
    this.show(world, selectedId);
  }

  /** While playing, pushes the piece under a click away from the camera and up a little. */
  push(event: MouseEvent): boolean {
    const id = this.pick(event);
    const aggregate = this.running?.find((made) => made.transformNode.id === id);
    if (!aggregate || aggregate.body.getMotionType() !== PhysicsMotionType.DYNAMIC) {
      return false;
    }
    const mesh = aggregate.transformNode;
    const eye = this.scene.activeCamera ?? this.camera;
    const away = mesh.getAbsolutePosition().subtract(eye.position);
    away.y = 0;
    const kick = away
      .normalize()
      .scale(3)
      .add(new Vector3(0, 3, 0));
    const mass = aggregate.body.getMassProperties().mass ?? 1;
    aggregate.body.applyImpulse(kick.scale(mass), mesh.getAbsolutePosition());
    return true;
  }

  show(world: WorldSnapshot, selectedId: string): void {
    if (this.running) {
      this.select(selectedId);
      return;
    }
    const room = roomOf(world);
    const shape = shapeKey(room);
    if (this.built && shape === this.shape) {
      this.move(this.built, room);
    } else {
      this.rebuild(room, startOf(world));
      this.shape = shape;
    }
    this.select(selectedId);
  }

  private move(built: BuiltRoom, room: Room): void {
    moveRoom(built, room);
    for (const { entity } of room.surfaces) {
      const panel = this.surfaces.get(entity.id);
      if (panel) {
        place(panel, entity);
      }
    }
  }

  /** A layer that draws mounted documents in this room and reports items dropped after a drag. */
  mounts(drop: (drop: MountDrop) => void): MountLayer {
    return new MountLayer({ scene: this.scene, camera: this.camera, canvas: this.element }, drop);
  }

  /** The entity under a click, or "" for none. */
  pick(event: MouseEvent): string {
    const rectangle = this.element.getBoundingClientRect();
    const scale = this.engine.getRenderWidth() / rectangle.width;
    const hit = this.scene.pick(
      (event.clientX - rectangle.left) * scale,
      (event.clientY - rectangle.top) * scale,
    );
    const id = hit.pickedMesh?.id ?? "";
    return this.meshes.has(id) ? id : "";
  }

  dispose(): void {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }

  private rebuild(room: Room, start: Eye | undefined): void {
    if (this.built) {
      disposeRoom(this.built);
    }
    for (const panel of this.surfaces.values()) {
      panel.dispose();
    }
    const first = this.built === null;
    this.built = buildRoom(this.scene, room);
    this.fill.setEnabled(room.lights.length === 0);
    this.surfaces = new Map(
      room.surfaces.map(({ entity, value }) => {
        const panel = CreatePlane(
          entity.id,
          { width: value.width, height: value.height },
          this.scene,
        );
        const material = new StandardMaterial(`${entity.id}/screen`, this.scene);
        material.diffuseColor = new Color3(0.93, 0.94, 0.96);
        material.backFaceCulling = false;
        panel.setMaterialById(material.id);
        place(panel, entity);
        return [entity.id, panel];
      }),
    );
    // Everything solid in the room stops someone walking through it.
    for (const mesh of this.meshes.values()) {
      mesh.checkCollisions = true;
    }
    if (first) {
      this.frame(start);
    }
  }

  /** A floor grid under the room, only in the view: it is not part of the World. */
  private floor(): void {
    const floor = CreateGround(
      "view/floor",
      { width: 20, height: 20, subdivisions: 20 },
      this.scene,
    );
    const material = new StandardMaterial("view/floor", this.scene);
    material.diffuseColor = new Color3(0.22, 0.24, 0.28);
    material.wireframe = true;
    floor.setMaterialById(material.id);
    floor.isPickable = false;
    floor.checkCollisions = true;
  }

  /** Looks from the World's start view, or else at the middle of what the room has. */
  private frame(start: Eye | undefined): void {
    if (start) {
      this.camera.setTarget(start.target);
      this.camera.setPosition(start.position);
      return;
    }
    const meshes = [...this.meshes.values()];
    if (!meshes.length) {
      return;
    }
    const centers = meshes.map((mesh) => mesh.getBoundingInfo().boundingSphere.centerWorld);
    const sum = centers.reduce((total, center) => total.add(center), Vector3.Zero());
    this.camera.setTarget(sum.scale(1 / centers.length));
  }

  jump(world: WorldSnapshot, key: string): boolean {
    if (this.walking || this.playing) {
      return false;
    }
    return this.focusLocation(world, key);
  }

  private focusLocation(world: WorldSnapshot, key: string) {
    const view = world.views.get(key);
    const eye = startOf(world, view ? (view.cameraOverrideId ?? view.cameraId) : key);
    if (eye) {
      this.frame(eye);
      this.select("");
      return true;
    }
    const point = world.entities.get(key)?.worldPosition;
    if (!point) {
      return false;
    }
    this.camera.setTarget(new Vector3(point.x, point.y, point.z ?? 0));
    this.select(key);
    return true;
  }

  select(id: string): void {
    this.highlight.removeAllMeshes();
    const mesh = this.meshes.get(id);
    if (mesh) {
      this.highlight.addMesh(mesh, Color3.FromHexString("#38bdf8"));
    }
  }
}
