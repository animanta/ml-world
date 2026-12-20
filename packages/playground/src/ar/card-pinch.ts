import type { MountDrag } from "../world/mount-drag";
import type { HandOptions } from "../hands";

interface Sample {
  x: number;
  y: number;
  pinch: number;
}

type Drag = Pick<MountDrag, "begin" | "follow" | "end" | "cancel">;

/** Require a fresh open hand after tracking loss or a missed grab. */
export class CardPinch {
  private armed = false;

  private target: string | undefined;

  constructor(private readonly drag: Drag) {}

  cancel() {
    this.armed = false;
    this.target = undefined;
    this.drag.cancel("hand");
  }

  update({ x, y, pinch }: Sample, options: Pick<HandOptions, "pinchOn" | "pinchOff">) {
    if (![x, y, pinch].every(Number.isFinite)) {
      this.cancel();
      return null;
    }
    if (pinch >= options.pinchOff) {
      this.armed = true;
      if (this.target) {
        const target = this.target;
        this.target = undefined;
        // Opening the fingers can shift the index tip. Keep the last held pose.
        this.drag.end("hand");
        return { action: "release", reason: "card-released", target };
      }
    } else if (this.armed && pinch < options.pinchOn) {
      this.armed = false;
      this.target = this.drag.begin("hand", [x, y]);
    } else if (this.target) {
      this.drag.follow("hand", [x, y]);
    }
    return this.target ? { action: "grab", reason: "card-held", target: this.target } : null;
  }
}
