import type { Board } from "@canvas-ir/toolkit";

const SESSION = "canvasIrSpatialDeskView";

/** The sample desk has a single local workspace. Keep navigation out of its World file. */
export function resumeDesk(board: Board): void {
  try {
    const raw = sessionStorage.getItem(SESSION);
    if (raw) {
      const state: unknown = JSON.parse(raw);
      restore(board, state);
    }
  } catch {
    // A restricted browser can still show the overview.
  }
  window.addEventListener("pagehide", () => {
    try {
      const { a: zoom, e: x, f: y } = board.view;
      sessionStorage.setItem(SESSION, JSON.stringify({ zoom, x, y, selected: board.selected }));
    } catch {
      // The layout has its own storage.
    }
  });
}

function restore(board: Board, state: unknown) {
  if (!state || typeof state !== "object") {
    return;
  }
  const { zoom, x, y, selected } = state as Record<string, unknown>;
  if (!valid(zoom) || zoom <= 0 || !valid(x) || !valid(y)) {
    return;
  }
  board.setView({ a: zoom, b: 0, c: 0, d: zoom, e: x, f: y });
  if (Array.isArray(selected)) {
    board.select(
      selected.filter((id: unknown): id is string => typeof id === "string" && board.exists(id)),
    );
  }
}

function valid(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
