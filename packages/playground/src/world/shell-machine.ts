import { MachinePlayer } from "./machine-player";
import { machineName } from "./machine-sample";
import { received } from "./shell-handoff";
import { opening } from "./shell-readiness";

const { authoring, deliverTo } = received();

const status = document.createElement("span");
status.setAttribute("role", "status");

const bar = document.createElement("div");
bar.style.cssText =
  "display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:14px;color:#20354b;font:16px system-ui";

const area = document.createElement("main");
area.style.cssText =
  "display:flex;height:100%;flex-direction:column;justify-content:center;align-items:center;background:#ecf2f8";

const player = new MachinePlayer(() => {
  status.textContent = player.status;
  for (const button of Array.from(bar.querySelectorAll("button"))) {
    button.disabled = !player.ready;
  }
  opening.ready();
});

function control(name: string, action: () => void) {
  const button = document.createElement("button");
  button.disabled = true;
  button.textContent = name;
  button.style.cssText =
    "padding:10px 18px;background:#1f496b;color:white;border:0;border-radius:8px;font:600 16px system-ui;cursor:pointer";
  button.onclick = action;
  return button;
}

const title = document.createElement("strong");
title.textContent = machineName;
status.textContent = player.status;
bar.append(
  title,
  control("Run", () => {
    player.run();
  }),
  control("Reset", () => {
    player.reset();
  }),
  control("Change view", () => {
    player.turn();
  }),
  status,
);
player.canvas.style.cssText =
  "display:block;width:min(100%, 1560px);height:auto;max-height:calc(100% - 85px);object-fit:contain";
player.canvas.setAttribute("aria-label", machineName);
area.append(player.canvas, bar);
document.body.replaceChildren(area);
deliverTo((events) => {
  const before = authoring.table;
  authoring.receive(events);
  if (before !== authoring.table) {
    void player.load(authoring.table);
  }
});
window.addEventListener(
  "pagehide",
  () => {
    player.close();
  },
  { once: true },
);
void player.load(authoring.table);
