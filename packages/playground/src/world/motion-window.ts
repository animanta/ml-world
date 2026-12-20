import type { Components, RecordingContext } from "canvas-ir";
import type { MountContext } from "@canvas-ir/world-document";
import { MotionPlayer, motionActions } from "./motion-player";
import { changeMotion } from "./motion-sample";

function writable(context: MountContext) {
  return context.mode === "edit" && context.document.writable;
}

function controls(ctx: RecordingContext, player: MotionPlayer, editable: boolean) {
  ctx.fillStyle = "#eef3f9";
  ctx.fillRect(0, 46, 1120, 640);
  ctx.drawImage(player.canvas, 0, 46, 1120, 510);
  ctx.fillStyle = "#b6c9dc";
  ctx.fillRect(22, 579, 1076, 10);
  ctx.fillStyle = "#08765d";
  ctx.fillRect(22, 579, (1076 * player.time) / (player.length || 1), 10);
  ctx.font = "600 21px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  motionActions.forEach((label, i) => {
    const left = 16 + i * 129;
    ctx.fillStyle = i >= 4 && !editable ? "#687989" : "#1f496b";
    ctx.beginPath();
    ctx.roundRect(left, 620, 118, 48, 10);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(label, left + 59, 644);
  });
  ctx.fillStyle = "#183453";
  ctx.font = "600 18px system-ui";
  ctx.fillText(player.status, 950, 644);
}

function activate(player: MotionPlayer, x: number, y: number) {
  if (y >= 562 && y <= 606) {
    player.seek(((x - 22) / 1076) * player.length);
  }
  if (y >= 620 && y <= 668 && x >= 16 && (x - 16) % 129 <= 118) {
    player.press(Math.floor((x - 16) / 129));
  }
}

export function motionWindow(components: Components, context: MountContext, render: () => void) {
  const player = new MotionPlayer(
    () => {
      component.redraw();
      render();
    },
    (edit) => {
      if (writable(context)) {
        context.document.edit((builder) => {
          changeMotion(builder, edit);
        });
      }
    },
  );
  const component = components.mount({
    id: "motion",
    state: {},
    draw(ctx) {
      controls(ctx, player, writable(context));
    },
    on: {
      click(event) {
        event.stopPropagation();
        activate(player, event.point.x, event.point.y);
      },
    },
  });
  return {
    bounds: { x: 0, y: 0, width: 1120, height: 686 },
    refresh() {
      player.load(context.document.table());
    },
    close() {
      player.close();
      components.unmount("motion");
    },
  };
}
