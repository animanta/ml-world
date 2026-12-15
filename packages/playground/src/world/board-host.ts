// Where the Playground keeps its board. On Playground pages that is the
// browser's storage; inside the Animanta editor it is the World document the
// editor was opened on, set before the Playground starts.

type BoardStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let host: BoardStore | undefined;

/** Keeps the board in `store` instead of the browser's storage. Call it before the Playground starts. */
export function hostBoard(store: BoardStore): void {
  host = store;
}

/** The store the board reads and writes. */
export function boardStore(): BoardStore {
  return host ?? localStorage;
}
