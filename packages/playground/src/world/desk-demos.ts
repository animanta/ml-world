import type { DesktopIcon } from "@canvas-ir/toolkit";
import type { Layout } from "./board-state";

// Only restore built-in document windows. Action icons can launch a picker or navigate.
export const samples = new Map([
  ["physics", "Physics sandbox"],
  ["paint", "Paint by numbers"],
  ["table", "A million rows"],
  ["points", "Ten million points"],
  ["galaxy", "Stars and planets"],
  ["map", "World map"],
  ["book", "War and Peace"],
  ["declaration", "Human rights in 529 languages"],
]);

type Icons = ReadonlyMap<string, Pick<DesktopIcon, "show" | "hide" | "open">>;

export function rememberDemo(layout: Layout, icons: Icons, name: string) {
  if (!samples.has(name)) {
    return false;
  }
  const open = icons.get(name)?.open?.() === true;
  if ((layout.openDemos?.[name] === true) === open) {
    return false;
  }
  (layout.openDemos ??= {})[name] = open;
  return true;
}

function isVisible(layout: Layout, name: string) {
  return layout.openDemos?.[name] === true && Object.hasOwn(layout.windows, name);
}

export function restoreDemos(layout: Layout, icons: Icons) {
  for (const name of samples.keys()) {
    const icon = icons.get(name);
    if (!icon?.open) {
      continue;
    }
    const visible = isVisible(layout, name);
    if (visible === icon.open()) {
      continue;
    }
    if (visible) {
      icon.show();
    } else {
      icon.hide?.();
    }
  }
}
