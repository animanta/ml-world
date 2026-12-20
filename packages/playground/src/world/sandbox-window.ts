import type { Components, Point, Scene } from "canvas-ir";
import type { MountContext } from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import { origin } from "../collage";
import { batch, createSandbox, sandboxButton } from "../physics-demo";
import type { Sandbox } from "../physics-demo";
import { pieceNode } from "../physics-scene";
import { sampleSource } from "./sample-source";
import { setup } from "./sandbox-setup";

const at = origin("physics");

export function dropBodies({ document, mode }: MountContext) {
  if (mode !== "edit" || !document.writable) {
    return;
  }
  document.edit((builder) => {
    const world = sampleSource(builder.current(), "physics");
    if (!world) {
      return;
    }
    let index = builder.read(ROOT_ID)?.children.length ?? 0;
    for (const piece of batch(6)) {
      const { tag, id, props, content } = pieceNode(piece);
      const children = content.map(({ tag: childTag, id: childId, props: child }) => ({
        tag: childTag,
        id: childId,
        props: {
          ...child,
          parameters: { ...child.parameters, collider: { ...child.parameters.collider } },
        },
      }));
      builder.insertNode(ROOT_ID, index++, { tag, id, props, children });
    }
  });
}

export class SandboxWindow {
  readonly bounds = { x: at.x - 16, y: at.y - 56, width: 652, height: 532 };

  private sandbox?: Sandbox;

  private frame = 0;

  private last = 0;

  private readonly scene: Scene;

  private readonly button;

  constructor(
    { scene, components }: { scene: Scene; components: Components },
    private readonly context: MountContext,
    private readonly render: () => void,
  ) {
    this.scene = scene;
    this.button = components.mount(
      sandboxButton(() => {
        dropBodies(this.context);
      }),
    );
  }

  refresh() {
    const world = sampleSource(this.context.document.table(), "physics");
    const pieces = world && setup(world);
    if (!pieces) {
      this.close();
      return;
    }
    const sandbox = (this.sandbox ??= createSandbox(this.scene, pieces));
    sandbox.sync(pieces);
    this.button.setState({ bodies: pieces.length });
    this.run();
  }

  private run() {
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number) => {
    this.frame = 0;
    const physics = this.sandbox?.physics;
    if (!physics) {
      return;
    }
    physics.step((now - this.last) / 1000);
    this.last = now;
    this.render();
    if (
      physics.dragging ||
      physics.bodies.some((id) => {
        const body = physics.body(id);
        return body?.isDynamic() && body.isAwake();
      })
    ) {
      this.frame = requestAnimationFrame(this.tick);
    }
  };

  grab(point: Point, scale: number) {
    const physics = this.sandbox?.physics;
    const id = this.scene
      .hitTest(point)
      .flatMap((hit) => hit.groups)
      .find((key) => physics?.body(key)?.isDynamic());
    if (!id || !physics?.grab(id, point)) {
      return undefined;
    }
    this.run();
    return {
      drag: (delta: Point) => {
        physics.drag({ x: point.x + delta.x / scale, y: point.y - delta.y / scale });
      },
      end: () => {
        physics.release();
      },
    };
  }

  close() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.sandbox?.physics.release();
  }
}
