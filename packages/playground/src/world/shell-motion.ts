import { received } from "./shell-handoff";
import { opening } from "./shell-readiness";
import { MotionPlayer, motionActions } from "./motion-player";
import { changeMotion } from "./motion-sample";
import type { MotionEdit } from "./motion-sample";

const { authoring, deliverTo } = received();

const area = document.createElement("main");
area.style.cssText =
  "display:flex;height:100%;flex-direction:column;justify-content:center;align-items:center;background:#e3f0fa;color:#183453;font:16px system-ui";

const bar = document.createElement("div");
bar.style.cssText =
  "display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:14px;justify-content:center";

const status = document.createElement("span");

const slider = document.createElement("input");
slider.type = "range";
slider.min = "0";
slider.step = "any";
slider.setAttribute("aria-label", "Take time");
slider.style.cssText = "width:min(92%,1100px);accent-color:#08765d";
slider.oninput = () => {
  player.seek(slider.valueAsNumber);
};

function refresh() {
  player.load(authoring.table);
}

async function save(edit: MotionEdit) {
  try {
    await authoring.edit((builder) => {
      changeMotion(builder, edit);
    });
    refresh();
  } catch {
    refresh();
    status.textContent = "Could not save this take.";
  }
}

const player = new MotionPlayer(
  () => {
    slider.max = String(player.length);
    slider.value = String(player.time);
    status.textContent = player.status;
  },
  (edit) => {
    void save(edit);
  },
);

const buttons = motionActions.map((label, i) => {
  const button = document.createElement("button");
  button.textContent = label;
  button.style.cssText =
    "padding:10px 16px;background:#1f496b;color:white;border:0;border-radius:8px;font:600 16px system-ui;cursor:pointer";
  button.onclick = () => {
    player.press(i);
  };
  button.hidden = i >= 4 && !authoring.writable;
  return button;
});

bar.append(...buttons, status);
player.canvas.style.cssText =
  "display:block;width:min(100%,1400px);height:auto;min-height:0;object-fit:contain";
player.canvas.setAttribute("aria-label", "Motion take");
area.append(player.canvas, slider, bar);
document.body.replaceChildren(area);
deliverTo((events) => {
  const before = authoring.table;
  authoring.receive(events);
  if (before !== authoring.table) {
    refresh();
  }
});
window.addEventListener(
  "pagehide",
  () => {
    player.close();
  },
  { once: true },
);
refresh();
opening.ready();
