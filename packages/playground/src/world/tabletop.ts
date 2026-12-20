import type { ToolPackage } from "@canvas-ir/toolkit";
import type { RecordingContext } from "canvas-ir";
import { stampTool } from "./stamp-tool";

const game = { owner: "world.tabletop", connectable: false };

function face(ctx: RecordingContext, width: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(-width / 2, -40, width, 80, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "#292a4b";
  ctx.lineWidth = 3;
  ctx.stroke();
}

function card(ctx: RecordingContext, value: number) {
  face(ctx, 56, value ? "#5442a8" : "#fffaf2");
  ctx.fillStyle = value ? "#cfc4ff" : "#de415f";
  ctx.beginPath();
  ctx.moveTo(0, -21);
  ctx.lineTo(14, 0);
  ctx.lineTo(0, 21);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();
  if (value) {
    ctx.strokeStyle = "#cfc4ff";
    ctx.lineWidth = 2;
    ctx.strokeRect(-21, -33, 42, 66);
  }
}

function die(ctx: RecordingContext, value: number) {
  face(ctx, 80, "#fffaf2");
  ctx.fillStyle = "#292a4b";
  const dot = (x: number, y: number) => {
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  };
  if (value % 2 === 1) {
    dot(0, 0);
  }
  for (const sign of [-1, 1]) {
    if (value >= 2) {
      dot(21 * sign, -21 * sign);
    }
    if (value >= 4) {
      dot(21 * sign, 21 * sign);
    }
    if (value === 6) {
      dot(21 * sign, 0);
    }
  }
}

function tile(ctx: RecordingContext, value: number) {
  face(ctx, 80, "#1f786b");
  ctx.rotate((value * Math.PI) / 2);
  ctx.beginPath();
  ctx.arc(-40, -40, 40, 0, Math.PI / 2);
  ctx.lineWidth = 16;
  ctx.strokeStyle = "#ffe2a0";
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#8b5939";
  ctx.setLineDash([5, 4]);
  ctx.stroke();
}

export const tabletopPackage: ToolPackage = {
  id: game.owner,
  tools: [
    stampTool({
      ...game,
      name: "card",
      text: "Card",
      key: "C",
      next: (value = 0) => (value ? 0 : 1),
      draw: card,
    }),
    stampTool({
      ...game,
      name: "die",
      text: "Die",
      key: "D",
      next: () => 1 + Math.floor(Math.random() * 6),
      draw: die,
    }),
    stampTool({
      ...game,
      name: "tile",
      text: "Tile",
      key: "I",
      next: (value = -1) => (value + 1) % 4,
      draw: tile,
    }),
  ],
};
