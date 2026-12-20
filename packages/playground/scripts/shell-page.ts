// The pages of the Animanta editor release: Playground pages with their
// stylesheet moved to a file and their script swapped for a bundled one,
// because the editor's frame runs no inline styles or scripts. The board
// page is the editor. Animanta closes an editor whose frame loads another
// page, so the experiments (Lighting, Breakable, Rules) and the board in 3D open inside the
// board's page: each ships its stylesheet and `<name>-page.js`, which holds
// the markup its script (part of `app.js`) expects to find.

/** A Playground page and what the release makes of it. */
export interface PageSource {
  /** The page's HTML, relative to `src/`. */
  readonly html: string;
  /** The script tag the page loads its module with. */
  readonly tag: string;
  /** The release's name for the page; its stylesheet takes the same name. */
  readonly name: string;
}

/** The experiments the board links to. */
export const EXPERIMENTS: readonly PageSource[] = [
  {
    html: "lighting/lighting.html",
    tag: '<script type="module" src="./lighting.ts"></script>',
    name: "lighting",
  },
  {
    html: "breakable/index.html",
    tag: '<script type="module" src="./main.ts"></script>',
    name: "breakable",
  },
  {
    html: "rules/index.html",
    tag: '<script type="module" src="./main.ts"></script>',
    name: "rules",
  },
  {
    html: "game.html",
    tag: '<script type="module" src="./game-main.ts"></script>',
    name: "game",
  },
];

export const BOARD_PAGE: PageSource = {
  html: "index.html",
  tag: '<script type="module" src="./main.ts"></script>',
  name: "index",
};

/**
 * Hides what leads to Playground pages the release can't open, lays out a
 * 3D World (the room fills the frame, with its buttons and status over it),
 * and places the way back to the board on experiment pages.
 */
const RELEASE_RULES = [
  ".mount-actions label,.mount-actions output{display:block;margin-top:10px}.mount-actions input,.mount-actions select{display:block;box-sizing:border-box;width:100%;padding:7px;font:inherit}.mount-actions form button{background:#5946b0;color:white}",
  ".mount-views{border:0;border-radius:12px;padding:18px;min-width:min(240px,70vw);font:15px system-ui}.mount-views::backdrop{background:#14213d66}.mount-views button{display:block;width:100%;margin-top:8px;padding:9px;border:0;border-radius:6px;cursor:pointer;font:inherit;text-align:left}.mount-views button:hover,.mount-views button:focus-visible{background:#5946b0;color:white}.world-tools{position:fixed;z-index:20;right:12px;bottom:12px;max-width:min(280px,85vw);max-height:70vh;overflow:auto;border-radius:12px;padding:10px;background:#fff;color:#182136;box-shadow:0 2px 12px #0003;font:14px system-ui}.world-tools.desk-transform{right:auto;left:12px;max-width:min(230px,60vw)}.desk-transform select{display:block;max-width:100%;padding:6px}.world-tools summary{cursor:pointer;font-weight:600}.world-tools button,.world-tools input{max-width:100%;padding:7px;margin:4px 2px}.world-tools img{display:block;width:100%;max-height:35vh;object-fit:contain}.world-tools output{display:block}",
  // The spatial desk is another board, opened by loading the page again,
  // which closes an Animanta editor.
  '#to-world,.playground-links a[href="?desk"]{display:none!important}',
  // The board in 3D, over the board: the room's canvas, its Fly button and the last thing that happened.
  ".board-3d{position:fixed;inset:0;width:100%;height:100%;display:block;z-index:4;touch-action:none}",
  ".board-3d-fly{position:fixed;left:16px;bottom:16px;z-index:5;font:600 15px/1 system-ui;padding:12px 20px;border-radius:999px;border:0;background:#fffe;color:#0f172a}",
  '.board-3d-fly[aria-pressed="true"]{background:#2563eb;color:#fff}',
  ".board-3d-event{position:fixed;left:16px;top:16px;z-index:5;margin:0;padding:6px 12px;border-radius:999px;background:#fffd;color:#0f172a;font:13px system-ui}",
  ".board-3d-event:empty{display:none}",
  ".board-in-3d .playground-links{display:none}",
  // Drawings in 3D, over the board, which keeps running under it for the room's screen.
  ".space-3d,.space-event,.space-back{display:none}",
  ".space-open .space-3d{display:block;position:fixed;inset:0;width:100%;height:100%;z-index:6;touch-action:none}",
  ".space-open .space-event:not(:empty){display:block;position:fixed;left:16px;top:16px;z-index:7;margin:0;padding:6px 12px;border-radius:999px;background:#fffd;color:#0f172a;font:13px system-ui}",
  ".space-open .space-back{display:block;position:fixed;left:16px;bottom:16px;z-index:7;font:14px system-ui;padding:6px 12px;border-radius:8px;border:1px solid #8884;background:#fffd;color:#111}",
  // Rules reads its mode once, when it starts, so it keeps the one it opened with.
  'a[href^="?mode="]{display:none!important}',
  ".room-view{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none}",
  ".room-bar{position:fixed;top:12px;left:12px;display:flex;gap:8px;flex-wrap:wrap;max-width:calc(100vw - 24px)}",
  ".room-bar button,.back-to-board{font:14px system-ui;padding:6px 12px;border-radius:8px;border:1px solid #8884;background:#fffd;color:#111}",
  ":is(.room-stage,.cinema) input[type=number]{width:68px}:is(.room-stage,.cinema) div{flex-wrap:wrap}:is(.room-stage,.cinema){max-width:min(460px,90vw);max-height:72vh;overflow:auto}",
  ":is(.room-stage,.cinema){border-radius:8px;padding:6px 12px;background:#fffffff2;color:#111;font:14px system-ui;align-self:flex-start}.room-bar{align-items:flex-start}:is(.room-stage,.cinema) summary{cursor:pointer}:is(.room-stage,.cinema) div:not([hidden]){display:flex;align-items:center;gap:8px;margin:8px 0}:is(.room-stage,.cinema) output{font:12px system-ui;max-width:140px}",
  ".cinema>output{margin-right:10px}.cinema:open{max-width:min(380px,85vw)}.cinema input{max-width:100%}",
  ".room-status{position:fixed;left:12px;bottom:12px;margin:0;max-width:min(560px,90vw);font:14px system-ui;color:#fff;text-shadow:0 1px 2px #000}",
  ".back-to-board{position:fixed;right:12px;bottom:12px;z-index:10}",
].join("\n");

export interface ShellPage {
  readonly html: string;
  readonly css: string;
}

/** A Playground page's stylesheet, and the page without it. */
async function splitPage(
  source: PageSource,
): Promise<{ readonly page: string; readonly css: string; readonly style: string }> {
  const page = await Bun.file(new URL(`../src/${source.html}`, import.meta.url)).text();
  const style = /<style>([\s\S]*?)<\/style>/u.exec(page);
  if (!style?.[1] || !page.includes(source.tag)) {
    throw new Error(`${source.html} has no stylesheet or script to move`);
  }
  return { page, style: style[0], css: `${style[1].trim()}\n${RELEASE_RULES}\n` };
}

function checkInline(html: string, source: PageSource): void {
  if (/<style|style="|<script>/u.test(html)) {
    throw new Error(`${source.html} still has inline styles or scripts`);
  }
}

/** The release's board page, loading `index.css` and `script`. */
export async function shellPage(
  source: PageSource,
  release: { readonly origin: string; readonly version: string; readonly script: string },
): Promise<ShellPage> {
  const { page, style, css } = await splitPage(source);
  const head = [
    `<meta name="shell-origin" content="${release.origin}">`,
    `<meta name="editor-version" content="${release.version}">`,
    `<link rel="stylesheet" href="${source.name}.css">`,
    '<link rel="modulepreload" href="app.js">',
  ].join("");
  const html = page
    .replace(style, head)
    .replace(source.tag, `<script type="module" src="${release.script}"></script>`);
  checkInline(html, source);
  return { html, css };
}

/** An experiment's stylesheet, and `<name>-page.js` with the markup its script expects. */
export async function experimentPage(
  source: PageSource,
): Promise<{ readonly css: string; readonly module: string }> {
  const { page, css } = await splitPage(source);
  const body = /<body>([\s\S]*)<\/body>/u.exec(page)?.[1]?.replace(source.tag, "").trim();
  if (body === undefined) {
    throw new Error(`${source.html} has no body`);
  }
  checkInline(body, source);
  return { css, module: `export const body = ${JSON.stringify(body)};\n` };
}
