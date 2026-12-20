import { expect, test } from "bun:test";
import { CardPinch } from "../src/ar/card-pinch";

function fixture() {
  const events: string[] = [];
  const gesture = new CardPinch({
    begin(pointer, [x]) {
      events.push("pick " + String(pointer));
      return x === 1 ? "card" : undefined;
    },
    follow(pointer, [x]) {
      events.push("move " + String(pointer) + " " + String(x));
    },
    end(pointer) {
      events.push("drop " + String(pointer));
    },
    cancel(pointer) {
      events.push("cancel " + String(pointer));
    },
  });
  const sample = (pinch: number, x = 1) =>
    gesture.update({ x, y: 2, pinch }, { pinchOn: 0.3, pinchOff: 0.48 });
  return { events, sample, gesture };
}

test("only a fresh pinch grabs, holds across threshold jitter and releases once", () => {
  const { events, sample } = fixture();
  expect(sample(0.2)).toBeNull();
  sample(1);
  expect(sample(0.2)?.target).toBe("card");
  expect(sample(0.4, 3)?.action).toBe("grab");
  expect(sample(0.6, 5)?.action).toBe("release");
  sample(0.8);
  expect(events).toEqual(["pick hand", "move hand 3", "drop hand"]);
});

test("a miss never grabs mid-drag and tracking loss cancels only the hand", () => {
  const { events, sample, gesture } = fixture();
  sample(1);
  sample(0.1, 0);
  sample(0.1);
  sample(1);
  sample(0.1);
  gesture.cancel();
  sample(0.1);
  sample(1);
  expect(events).toEqual(["pick hand", "pick hand", "cancel hand"]);
});

test("an invalid pose discards the pending move", () => {
  const { events, sample } = fixture();
  sample(1);
  sample(0.1);
  sample(0.1, NaN);
  sample(0.8);
  expect(events).toEqual(["pick hand", "cancel hand"]);
});
