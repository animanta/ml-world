import type { ScreenPlayer } from "./screen-player";
import type { RoomMounts } from "./shell-room-mounts";
import { add, v } from "@canvas-ir/motion";
import type { Direction } from "./camera-framing";
import type { Scene } from "@babylonjs/core/scene";
import { Mannequin } from "../motion/mannequin";
import { decodeRecording } from "./room-take";
import type { Performance, Role } from "./room-performers";
import type { Material } from "./shell-sdk";
import { received } from "./shell-handoff";

type Clip = Awaited<ReturnType<typeof decodeRecording>>;

export async function readRecording(file: Material, signal: AbortSignal) {
  const { sdk, connection } = received();
  const stream = sdk.streamMaterialFile(connection, file, signal);
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  signal.throwIfAborted();
  return decodeRecording(file, bytes);
}

class Player {
  readonly controller = new AbortController();

  private figure?: Mannequin;

  private clip?: Clip;

  constructor(readonly performance: Performance) {}

  async load(scene: Scene) {
    const { role, file } = this.performance;
    const clip = await readRecording(file, this.controller.signal);
    this.controller.signal.throwIfAborted();
    this.clip = clip;
    this.figure = new Mannequin(scene, "cast/" + role, {
      color: role === "Lead" ? "#06b6d4" : "#fb923c",
    });
  }

  get length() {
    return this.clip?.length ?? 0;
  }

  bounds() {
    const { x, y, z = 0 } = this.performance.position;
    return this.clip?.bounds().map((point) => add(point, v(x, y, z))) ?? [];
  }

  draw(time: number) {
    const frame = this.clip?.sample(time);
    const { x, y, z = 0 } = this.performance.position;
    if (frame) {
      const { offset, body } = frame;
      this.figure?.show(body, { x: x + offset.x, y: y + offset.y, z: z + offset.z });
    } else {
      this.figure?.root.setEnabled(false);
    }
  }

  dispose() {
    this.controller.abort();
    this.figure?.root.dispose(false, true);
  }
}

export class RoomStage {
  private readonly players = new Map<Role, Player>();

  private time = 0;

  wrapped = false;

  get elapsed() {
    return this.time;
  }

  get length() {
    const lengths = Array.from(this.players.values(), (player) => player.length);
    return lengths.length && lengths.every((value) => value > 0) ? Math.max(...lengths) : 0;
  }

  bounds(subject: Direction["subject"]) {
    if (subject === "Both") {
      return this.players.size === 2
        ? Array.from(this.players.values()).flatMap((player) => player.bounds())
        : [];
    }
    return this.players.get(subject)?.bounds() ?? [];
  }

  seekTo(time: number) {
    this.time = time;
    this.playing = false;
  }

  restart() {
    this.time = 0;
    this.playing = true;
  }

  private running = true;

  onPlayChange?: () => void;

  get playing() {
    return this.running;
  }

  set playing(value: boolean) {
    this.running = value;
    this.onPlayChange?.();
  }

  readonly seek = document.createElement("input");

  constructor(
    private readonly scene: Scene,
    readonly cinema: ScreenPlayer,
    readonly mounts: Pick<RoomMounts, "pins" | "render"> | undefined,
  ) {
    this.seek.type = "range";
    this.seek.min = "0";
    this.seek.step = "1";
    this.seek.setAttribute("aria-label", "Performance time");
    this.seek.oninput = () => {
      this.seekTo(this.seek.valueAsNumber);
    };
    scene.onBeforeRenderObservable.add(() => {
      this.frame();
    });
  }

  private frame() {
    if (!this.players.size) {
      return;
    }
    const length = Math.max(...Array.from(this.players.values(), (player) => player.length));
    if (!length) {
      return;
    }
    this.wrapped = false;
    if (this.playing) {
      const next = this.time + this.scene.getEngine().getDeltaTime();
      this.wrapped = next >= length;
      this.time = next % length;
    }
    this.seek.max = String(length);
    this.seek.value = String(this.time);
    for (const player of this.players.values()) {
      player.draw(this.time);
    }
  }

  clear(role: Role) {
    this.players.get(role)?.dispose();
    this.players.delete(role);
  }

  sync(role: Role, part: Performance | undefined, status: HTMLElement) {
    const current = this.players.get(role);
    if (current && part && JSON.stringify(current.performance.file) === JSON.stringify(part.file)) {
      current.performance.position = part.position;
      return;
    }
    this.clear(role);
    if (current || part) {
      status.textContent = "";
    }
    if (!part) {
      return;
    }
    const player = new Player(part);
    this.players.set(role, player);
    status.textContent = "Loading…";
    void player.load(this.scene).then(
      () => {
        if (this.players.get(role) === player) {
          status.textContent = "Ready";
          this.time = current && !this.playing ? Math.min(this.time, this.length) : 0;
        }
      },
      () => {
        if (this.players.get(role) === player) {
          status.textContent = "Recording unavailable";
        }
      },
    );
  }
}
