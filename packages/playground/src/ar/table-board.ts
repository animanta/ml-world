import { CardPinch } from "./card-pinch";
import type { HandOptions } from "../hands";
import type { HandEstimate } from "./hand";
import { MountLayer } from "../world/mount-layer";
import { BOARD } from "../world/sample-board";
import { BoardDocument } from "./board-document";
import type { RoomStage } from "../world/mount-drag";

function control<T extends HTMLElement>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error("Missing " + selector);
  }
  return element;
}

const feedback = {
  refused: "Не удалось переместить карточку",
  table: "Карточка на столе",
  board: "Карточка на доске",
};

export class TableBoard {
  private readonly layer: MountLayer;

  private current: BoardDocument | undefined;

  private readonly toggle = control("#board-toggle", HTMLButtonElement);

  private readonly save = control("#board-save", HTMLButtonElement);

  private readonly status = control("#board-status", HTMLElement);

  private readonly pinching = control("#board-pinch", HTMLInputElement);

  private readonly gesture: CardPinch;

  constructor(
    private readonly stage: RoomStage,
    download: (text: string) => void,
  ) {
    this.layer = new MountLayer(stage, (drop) => {
      if (this.current) {
        this.status.textContent = feedback[this.current.move(drop)];
        this.redraw();
      }
    });
    this.gesture = new CardPinch(this.layer.drag);
    this.pinching.onchange = () => {
      this.cancelHand();
      this.hint();
    };
    this.layer.editable = false;
    this.toggle.onclick = () => {
      this.current ??= new BoardDocument(BOARD);
      this.show(!this.visible);
    };
    this.save.onclick = () => {
      if (this.current) {
        download(this.current.save());
      }
    };
    const input = control("#board-open", HTMLInputElement);
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        input.value = "";
        void this.open(file);
      }
    };
  }

  private visible = false;

  get shown() {
    return this.visible;
  }

  private async open(file: File) {
    try {
      const next = new BoardDocument(await file.text());
      this.current?.element.dispose();
      this.current = next;
      this.show(true);
    } catch {
      this.status.textContent = "Выберите файл двумерного World или сохранённого стола.";
    }
  }

  private show(visible: boolean) {
    this.visible = visible;
    this.toggle.textContent = visible ? "Скрыть доску" : "Показать доску";
    this.save.disabled = false;
    this.cancelHand();
    this.hint();
    this.redraw();
  }

  private hint() {
    const text = this.pinching.checked
      ? "Возьмите карточку щипком или перетащите по экрану"
      : "Перетащите карточку пальцем по экрану";
    this.status.textContent = this.visible ? text : "";
  }

  get usesHand() {
    return this.visible && this.pinching.checked && this.layer.editable;
  }

  cancelHand() {
    this.gesture.cancel();
  }

  hand(estimate: HandEstimate, options: HandOptions) {
    const tip = estimate.pixels[8];
    const { canvas, scene } = this.stage;
    if (
      !estimate.calibrated ||
      !tip ||
      tip.x < 0 ||
      tip.x > canvas.width ||
      tip.y < 0 ||
      tip.y > canvas.height
    ) {
      this.cancelHand();
      return null;
    }
    const engine = scene.getEngine();
    return this.gesture.update(
      {
        x: (tip.x * engine.getRenderWidth()) / canvas.width,
        y: (tip.y * engine.getRenderHeight()) / canvas.height,
        pinch: estimate.pinch,
      },
      options,
    );
  }

  private redraw() {
    this.layer.show(this.visible && this.current ? [this.current] : []);
  }

  track(active: boolean) {
    if (this.layer.editable && !active) {
      this.cancelHand();
      this.layer.cancelDrag();
    }
    this.layer.editable = active;
  }
}
