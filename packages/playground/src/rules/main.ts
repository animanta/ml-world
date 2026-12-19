// One small game under two rule sets, side by side: the same wall and tile
// wait for confirmed moves on the left and run on a clock on the right.
// Breaking the wall gets the tile through, and an opened .world goes to both.
import { BreakableBoard } from "@canvas-ir/world-example/breakable";
import bundled from "@canvas-ir/world-example/breakable.world" with { type: "text" };
import { ArcadeChallenge, TabletopChallenge } from "@canvas-ir/world-example/challenges";
import type { Turn } from "@canvas-ir/world-example/challenges";
import { drawBoard, wallDetails } from "../breakable/view";
import { watchWorldFile } from "../breakable/open-world";
import { element } from "../world/controls";
import { loadHavok } from "../world/havok-source";

type Fresh = () => BreakableBoard;

function part<T extends Element>(root: Element, selector: string, type: abstract new () => T): T {
  const node = root.querySelector(selector);
  if (!(node instanceof type)) {
    throw new Error(`Missing rules control "${selector}"`);
  }
  return node;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const TURNS: readonly Turn[] = ["approach", "cross", "wait"];

const WON = "Wall broken, tile through";

class GameView {
  readonly status: HTMLParagraphElement;

  readonly counter: HTMLOutputElement;

  readonly again: HTMLButtonElement;

  private readonly impact: HTMLOutputElement;

  private readonly preview: SVGSVGElement;

  constructor(readonly root: HTMLElement) {
    this.status = part(root, ".status", HTMLParagraphElement);
    this.counter = part(root, ".counter", HTMLOutputElement);
    this.again = part(root, ".again", HTMLButtonElement);
    this.impact = part(root, ".impact", HTMLOutputElement);
    this.preview = part(root, ".corridor", SVGSVGElement);
  }

  draw(board: BreakableBoard): void {
    const snapshot = board.read();
    this.impact.value = wallDetails(snapshot);
    drawBoard(this.preview, snapshot);
  }
}

class TurnGame {
  private game: TabletopChallenge;

  private readonly confirm: HTMLButtonElement;

  constructor(
    private readonly view: GameView,
    private board: BreakableBoard,
    fresh: Fresh,
  ) {
    this.game = new TabletopChallenge(board);
    this.confirm = part(view.root, ".confirm", HTMLButtonElement);
    for (const turn of TURNS) {
      part(view.root, `[data-turn="${turn}"]`, HTMLButtonElement).addEventListener("click", () => {
        this.game.propose(turn);
        this.render();
      });
    }
    this.confirm.addEventListener("click", () => {
      this.game.confirm();
      this.render();
    });
    view.again.addEventListener("click", () => {
      this.replace(fresh());
    });
    view.again.disabled = false;
    this.render();
  }

  replace(board: BreakableBoard): void {
    this.board.dispose();
    this.board = board;
    this.game = new TabletopChallenge(board);
    this.render();
  }

  dispose(): void {
    this.board.dispose();
  }

  private render(): void {
    const { result, remaining, pending } = this.game.read();
    this.confirm.disabled = pending === undefined;
    this.view.draw(this.board);
    this.view.counter.value = `${String(remaining)} ${remaining === 1 ? "move" : "moves"} left`;
    if (result === "playing") {
      this.view.status.textContent = pending ? `Confirm ${pending}?` : "Choose a move";
      return;
    }
    this.view.status.textContent = result === "won" ? WON : "Out of moves";
  }
}

class ClockGame {
  private game: ArcadeChallenge;

  private time: number | undefined;

  private held = false;

  private frame = 0;

  private readonly start: HTMLButtonElement;

  constructor(
    private readonly view: GameView,
    private board: BreakableBoard,
    fresh: Fresh,
  ) {
    this.game = new ArcadeChallenge(board);
    this.start = part(view.root, ".start", HTMLButtonElement);
    this.start.addEventListener("click", () => {
      this.begin();
    });
    view.again.addEventListener("click", () => {
      this.replace(fresh());
    });
    this.wireBoost(part(view.root, ".boost", HTMLButtonElement));
    this.start.disabled = false;
    view.again.disabled = false;
    this.render();
  }

  replace(board: BreakableBoard): void {
    this.stop();
    this.board.dispose();
    this.board = board;
    this.game = new ArcadeChallenge(board);
    this.start.disabled = false;
    this.render();
  }

  dispose(): void {
    this.stop();
    this.board.dispose();
  }

  private wireBoost(boost: HTMLButtonElement): void {
    boost.addEventListener("pointerdown", (event) => {
      boost.setPointerCapture(event.pointerId);
      this.setBoost(true);
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
      boost.addEventListener(event, () => {
        this.setBoost(false);
      });
    }
    window.addEventListener("keydown", (event) => {
      if (event.code === "Space" && this.time !== undefined) {
        event.preventDefault();
        this.setBoost(true);
      }
    });
    window.addEventListener("keyup", (event) => {
      if (event.code === "Space") {
        this.setBoost(false);
      }
    });
    window.addEventListener("blur", () => {
      this.setBoost(false);
    });
  }

  private setBoost(held: boolean): void {
    this.advance(performance.now());
    this.held = held && this.time !== undefined;
  }

  private begin(): void {
    this.start.disabled = true;
    this.time = performance.now();
    const animate = (now: number): void => {
      this.advance(now);
      if (this.time !== undefined) {
        this.frame = requestAnimationFrame(animate);
      }
    };
    this.frame = requestAnimationFrame(animate);
    this.render();
  }

  private advance(now: number): void {
    if (this.time === undefined) {
      return;
    }
    this.game.advanceTo(Math.floor((now - this.time) * 0.06), this.held);
    if (this.game.read().result !== "playing") {
      this.stop();
    }
    this.render();
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.time = undefined;
    this.held = false;
  }

  private render(): void {
    const { result, left, boost } = this.game.read();
    this.view.draw(this.board);
    this.view.counter.value = `${(left / 60).toFixed(1)} s · boost ${String(boost)} ticks`;
    if (result === "playing") {
      this.view.status.textContent = this.time === undefined ? "Ready" : "Hit the wall";
      return;
    }
    this.view.status.textContent = result === "won" ? WON : "Time's up";
  }
}

function play(wasm: Awaited<ReturnType<typeof loadHavok>>): void {
  let source = bundled;
  const fresh: Fresh = () => BreakableBoard.open(source, wasm);
  const turns = new TurnGame(new GameView(element("turns", HTMLElement)), fresh(), fresh);
  const clock = new ClockGame(new GameView(element("clock", HTMLElement)), fresh(), fresh);
  const result = element("result", HTMLParagraphElement);
  const cancel = watchWorldFile(
    element("world-file", HTMLInputElement),
    (next) => {
      const boards = [BreakableBoard.open(next, wasm), BreakableBoard.open(next, wasm)] as const;
      source = next;
      turns.replace(boards[0]);
      clock.replace(boards[1]);
      result.textContent = "";
    },
    (text) => {
      result.textContent = text;
    },
  );
  window.addEventListener("pagehide", () => {
    cancel();
    turns.dispose();
    clock.dispose();
  });
}

try {
  play(await loadHavok());
} catch (error) {
  element("result", HTMLParagraphElement).textContent = message(error);
}
