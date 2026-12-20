import type { ImageRegistry } from "@canvas-ir/toolkit";
import type { Components, RecordingContext } from "canvas-ir";
import type { MountContext } from "@canvas-ir/world-document";
import { projectWorld } from "@canvas-ir/world-document";
import { PELICAN_COURSE } from "../pelican-course";
import { rideCourse } from "./ride-course";
import { RidePlayer, actions } from "./ride-player";

function toolbar(ctx: RecordingContext, player: RidePlayer) {
  ctx.font = "600 21px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  actions.forEach((label, i) => {
    const left = 16 + i * 143;
    ctx.fillStyle = player.active(i) ? "#08765d" : "#1f496b";
    ctx.beginPath();
    ctx.roundRect(left, 620, 131, 48, 10);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(label, left + 65, 644);
  });
  ctx.fillStyle = "#1f496b";
  ctx.fillText(player.status, 910, 644);
  if (player.message) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(180, 64, 760, 42);
    ctx.fillStyle = "#16395b";
    ctx.fillText(player.message, 560, 85);
  }
}

function drawScreen(ctx: RecordingContext, player: RidePlayer) {
  ctx.fillStyle = "#eef3f9";
  ctx.fillRect(0, 46, 1120, 640);
  ctx.fillStyle = "#c3ebff";
  ctx.fillRect(0, 46, 1120, 560);
  ctx.drawImage(player.canvas, 0, 46, 1120, 560);
  toolbar(ctx, player);
}

function source(context?: MountContext) {
  if (!context) {
    return PELICAN_COURSE;
  }
  const world = projectWorld(context.document.table());
  return world.ok ? rideCourse(world.value) : undefined;
}

export function rideWindow(
  components: Components,
  render: () => void,
  { context, images }: { context?: MountContext; images?: ImageRegistry },
) {
  const player = new RidePlayer(() => {
    component.redraw();
    render();
  });
  images?.add("ride:screen", player.canvas);
  const component = components.mount({
    id: "ride",
    state: {},
    draw(ctx) {
      drawScreen(ctx, player);
    },
    on: {
      click(event, held) {
        event.stopPropagation();
        const x = event.point.x - held.transform.e - 16;
        const y = event.point.y - held.transform.f;
        if (x >= 0 && x % 143 < 131 && y >= 620 && y <= 668) {
          player.press(Math.floor(x / 143));
        }
      },
    },
  });
  return {
    bounds: { x: 0, y: 0, width: 1120, height: 686 },
    refresh() {
      player.load(source(context));
    },
    close() {
      player.close();
      images?.delete("ride:screen");
      components.unmount("ride");
    },
  };
}
