import { received } from "./shell-handoff";
import { opening } from "./shell-readiness";
import { rideCourse } from "./ride-course";
import { RidePlayer, actions } from "./ride-player";

const { authoring, deliverTo } = received();

const area = document.createElement("main");
area.style.cssText =
  "display:flex;height:100%;flex-direction:column;justify-content:center;align-items:center;background:#ecf2f8;color:#20354b;font:16px system-ui";
const bar = document.createElement("div");
bar.style.cssText =
  "display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px;justify-content:center";
const status = document.createElement("span");

const message = document.createElement("div");
message.setAttribute("role", "status");
message.style.cssText = "min-height:24px;padding:4px;text-align:center";
const player = new RidePlayer(() => {
  if (status.textContent !== player.status) {
    status.textContent = player.status;
  }
  const hint = player.message || "Toggle the controls or hold ← → to ride and Space to flap.";
  if (message.textContent !== hint) {
    message.textContent = hint;
  }
  buttons.forEach((button, i) => {
    if (i < 3 && button.getAttribute("aria-pressed") !== String(player.active(i))) {
      button.setAttribute("aria-pressed", String(player.active(i)));
      button.style.background = player.active(i) ? "#08765d" : "#1f496b";
    }
  });
});

const buttons = actions.map((name, i) => {
  const button = document.createElement("button");
  button.textContent = name;
  button.style.cssText =
    "padding:10px 16px;background:#1f496b;color:white;border:0;border-radius:8px;font:600 16px system-ui;cursor:pointer";
  button.onclick = () => {
    player.press(i);
    button.blur();
  };
  return button;
});

const keys = new Map([
  ["ArrowRight", 0],
  ["KeyD", 0],
  ["ArrowLeft", 1],
  ["KeyA", 1],
  ["Space", 2],
  ["ArrowUp", 2],
  ["KeyW", 2],
  ["KeyR", 4],
]);

function shouldHandle(i: number, type: string) {
  return i !== 4 || type === "keydown";
}

function control(event: KeyboardEvent) {
  const i = keys.get(event.code);
  if (
    i === undefined ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.target instanceof HTMLButtonElement
  ) {
    return;
  }
  event.preventDefault();
  if (!event.repeat && shouldHandle(i, event.type)) {
    player.press(i, event.type === "keydown");
  }
}
window.addEventListener("keydown", control);
window.addEventListener("keyup", control);
window.addEventListener("blur", () => {
  player.pause();
});
window.addEventListener(
  "pagehide",
  () => {
    player.close();
  },
  { once: true },
);
bar.append(...buttons, status);
player.canvas.style.cssText =
  "display:block;background:#c3ebff;width:min(100%,1560px);height:auto;min-height:0;object-fit:contain";
player.canvas.setAttribute("aria-label", "Pelican Ride");
area.append(player.canvas, bar, message);
document.body.replaceChildren(area);
function refresh() {
  player.load(rideCourse(authoring.world));
}
deliverTo((events) => {
  authoring.receive(events);
  refresh();
});
refresh();
opening.ready();
