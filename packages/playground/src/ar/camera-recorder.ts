import { PhoneMove, maxGap } from "./camera-move";
import type { Pose } from "./geometry";

export class CameraRecorder {
  private move: PhoneMove | undefined;

  private recorded: PhoneMove | undefined;

  private readonly button = document.createElement("button");

  private readonly save = document.createElement("button");

  private readonly status = document.createElement("output");

  constructor(host: HTMLElement, download: (text: string) => void) {
    this.button.textContent = "Записать ход камеры";
    this.button.disabled = true;
    this.button.onclick = () => {
      if (this.move) {
        this.finish();
      } else {
        this.move = new PhoneMove();
        this.save.textContent = "Скачать предыдущий ход";
        this.button.textContent = "Стоп";
        this.save.hidden = true;
        this.status.textContent = "Идёт запись…";
      }
    };
    this.save.textContent = "Скачать ход камеры";
    this.save.hidden = true;
    this.save.onclick = () => {
      if (this.recorded) {
        download(this.recorded.export());
      }
    };
    host.append(this.button, this.save, this.status);
  }

  private finish() {
    if (this.move && this.move.samples.length >= 2) {
      this.recorded = this.move;
      this.save.textContent = "Скачать ход камеры";
      this.status.textContent = "Сохраните движение для World.";
    } else {
      this.status.textContent = "Не хватает кадров.";
    }
    this.reset();
  }

  private reset() {
    this.move = undefined;
    this.button.textContent = "Записать ход камеры";
    this.save.hidden = !this.recorded;
  }

  stop() {
    this.button.disabled = true;
    if (this.move) {
      this.status.textContent = "Запись отменена.";
      this.reset();
    }
  }

  track(pose: Pose, time: number, automatic: boolean) {
    if (!automatic) {
      this.stop();
      return;
    }
    this.button.disabled = false;
    const result = this.move?.add(pose, time);
    if (result === "lost") {
      this.reset();
      this.status.textContent = "Потеряна привязка. Запишите заново.";
    } else if (result === "full") {
      this.finish();
    } else if (this.move) {
      this.status.textContent =
        String(Math.floor((this.move.samples.at(-1)?.time ?? 0) / 1000)) + " с";
    }
  }

  missing(time: number) {
    if (time > maxGap) {
      this.stop();
    }
  }
}
