// Where the Playground keeps its board. On Playground pages that is the
// browser's storage; inside the Animanta editor it is the World document the
// editor was opened on, set before the Playground starts.

type BoardStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Shows an experiment the board links to, in place of the board. */
type PageOpener = (name: string, mode: string) => void;

let host: BoardStore | undefined;

let pages: PageOpener | undefined;

/**
 * Keeps the board in `store` instead of the browser's storage, and opens the
 * experiments it links to with `open`. Call it before the Playground starts.
 */
export function hostBoard(store: BoardStore, open: PageOpener): void {
  host = store;
  pages = open;
}

/** The store the board reads and writes. */
export function boardStore(): BoardStore {
  return host ?? localStorage;
}

/** How the host shows the board's experiments, when it has its own way. */
export function hostedPages(): PageOpener | undefined {
  return pages;
}
