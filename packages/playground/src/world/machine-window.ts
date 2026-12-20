import type { Components, RecordingContext } from "canvas-ir";
import type { MountContext } from "@canvas-ir/world-document";
import { MachinePlayer } from "./machine-player";

const buttons = ["Run", "Reset", "Change view"];

function toolbar(ctx: RecordingContext, player: MachinePlayer) {
  ctx.font = "600 21px system-ui";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  buttons.forEach((label, index) => {
    const left = 16 + index * 176;
    ctx.fillStyle = "#1f496b";
    ctx.beginPath();
    ctx.roundRect(left, 620, 162, 48, 10);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(label, left + 81, 644);
  });
  ctx.textAlign = "start";
  ctx.fillStyle = "#1f496b";
  ctx.fillText(player.status, 562, 644);
}

function activate(x: number, y: number, player: MachinePlayer) {
  const index = Math.floor((x - 16) / 176);
  if (!player.ready || y < 620 || y > 668 || x - 16 - index * 176 > 162) {
    return;
  }
  if (index === 0) {
    player.run();
  }
  if (index === 1) {
    player.reset();
  }
  if (index === 2) {
    player.turn();
  }
}

export function machineWindow(components: Components, context: MountContext, render: () => void) {
  const player = new MachinePlayer(() => {
    component.redraw();
    render();
  });
  const component = components.mount({
    id: "machine",
    state: {},
    draw(ctx) {
      ctx.fillStyle = "#eef3f9";
      ctx.fillRect(0, 46, 1120, 640);
      if (player.ready) {
        ctx.drawImage(player.canvas, 0, 46, 1120, 560);
      }
      toolbar(ctx, player);
    },
    on: {
      click(event) {
        event.stopPropagation();
        activate(event.point.x, event.point.y, player);
      },
    },
  });
  return {
    bounds: { x: 0, y: 0, width: 1120, height: 686 },
    refresh() {
      void player.load(context.document.table());
    },
    close() {
      player.close();
      components.unmount("machine");
    },
  };
}
