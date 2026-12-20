import { startGame } from "../game";
import type { Course } from "../game-course";

export const actions = ["Pedal", "Reverse", "Flap", "Pause", "Reset"];

const inputs = ["right", "left", "flap"] as const;

export class RidePlayer {
  readonly canvas = document.createElement("canvas");

  private game: ReturnType<typeof startGame> | undefined;

  private frame = 0;

  private last = 0;

  private source = "";

  private course: Course | undefined;

  status = "";

  message = "";

  constructor(private readonly render: () => void) {}

  load(course: Course | undefined) {
    const source = course ? JSON.stringify(course) : "invalid";
    if (this.source === source) {
      return;
    }
    this.close();
    this.source = source;
    this.course = course;
    this.message = "";
    this.status = "Course unavailable";
    this.canvas.width = 1080;
    this.canvas.height = 540;
    if (course) {
      this.game = startGame(
        {
          canvas: this.canvas,
          hud: ({ time, fish, total, stamina }) => {
            this.status = `${time.toFixed(1)} s   ·   Fish ${String(fish)}/${String(total)}   ·   Wings ${String(Math.round(stamina * 100))}%`;
          },
          message: (text) => {
            this.message = (text ?? "").replace(/press R/i, "use Reset");
          },
        },
        course,
      );
      this.draw(0);
    }
    this.render();
  }

  private draw(dt: number) {
    this.game?.frame(dt, { width: 1080, height: 540, dpr: 1 });
  }

  private play() {
    if (this.frame) {
      return;
    }
    this.last = performance.now();
    const tick = (now: number) => {
      this.draw(Math.max(0, Math.min(0.05, (now - this.last) / 1000)));
      this.last = now;
      this.frame = this.game?.finished() ? 0 : requestAnimationFrame(tick);
      this.render();
    };
    this.frame = requestAnimationFrame(tick);
  }

  pause() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.game) {
      Object.assign(this.game.input, { left: false, right: false, flap: false });
    }
    this.render();
  }

  active(index: number) {
    const key = inputs[index];
    return key && this.game?.input[key] === true;
  }

  press(index: number, held?: boolean) {
    if (!this.game) {
      return;
    }
    const key = inputs[index];
    if (key) {
      this.change(key, held ?? !this.game.input[key]);
    } else if (index === 3) {
      this.pause();
    } else if (index === 4) {
      this.source = "";
      this.load(this.course);
    }
  }

  private change(key: (typeof inputs)[number], pressed: boolean) {
    if (!this.game || this.game.finished()) {
      return;
    }
    const { input } = this.game;
    if (pressed) {
      if (key !== "flap") {
        input.left = input.right = false;
      }
      this.play();
    }
    input[key] = pressed;
  }

  close() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.game = undefined;
  }
}
