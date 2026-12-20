import { CONNECTABLE } from "@canvas-ir/toolkit";
import type { ToolPackage } from "@canvas-ir/toolkit";
import type { RecordingContext } from "canvas-ir";
import { stampTool } from "./stamp-tool";

const owner = "world.stickers";

function sticker(ctx: RecordingContext, value: number) {
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, 2 * Math.PI);
  ctx.fillStyle = ["#ffcf48", "#7be3c2", "#ff9eae"][value] ?? "#ffcf48";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = "#262642";
  for (const x of [-12, 12]) {
    ctx.beginPath();
    ctx.arc(x, -6, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(-14, 11);
  ctx.quadraticCurveTo(0, value === 2 ? -2 : 26, 14, 11);
  ctx.strokeStyle = "#262642";
  ctx.lineCap = "round";
  ctx.lineWidth = 4;
  ctx.stroke();
}

export const stickerPackage: ToolPackage = {
  id: owner,
  tools: [
    {
      interfaces: [{ ...CONNECTABLE, data: { outline: "ellipse", ports: {}, onDelete: "detach" } }],
      ...stampTool({
        name: "sticker",
        text: "Sticker",
        key: "S",
        owner,
        connectable: true,
        next: (value = -1) => (value + 1) % 3,
        draw: sticker,
      }),
    },
  ],
};
