import { expect, test } from "bun:test";
import { Scene } from "canvas-ir";
import { BoardConnectors } from "../src/board-connectors";
import { recordGroup } from "../src/board-documents";
import { CONNECTABLE, connectable, endpoint } from "../src/connectable";
import { fromMeta } from "../src/connectors";

const box = { x: 0, y: 0, width: 100, height: 50 };

const data = { outline: "ellipse", ports: { jack: { x: 1, y: 0.5 } }, onDelete: "detach" } as const;

const offer = { ...CONNECTABLE, data };

test("offers must uniquely implement the pinned version with valid coordinates", () => {
  expect(connectable([offer])).toEqual(data);
  expect(connectable([offer, offer])).toBeUndefined();
  expect(connectable([offer], { ...CONNECTABLE, version: "2" })).toBeUndefined();
  expect(
    connectable([{ ...offer, data: { ...data, ports: { bad: { x: 2, y: 0 } } } }]),
  ).toBeUndefined();
});

test("ellipse intersection, legacy link and absent port", () => {
  const fallback = { x: 100, y: 50 };
  const options = { fallback, gap: 0 };
  const target = { box, data };
  const point = endpoint(CONNECTABLE, target, options);
  expect(point.x).toBeCloseTo(50 + 50 * Math.SQRT1_2);
  expect(point.y).toBeCloseTo(25 + 25 * Math.SQRT1_2);
  expect(endpoint(undefined, target, options)).toEqual(fallback);
  expect(endpoint({ ...CONNECTABLE, port: "missing" }, target, options)).toEqual(fallback);
});

function fixture(onDelete: string) {
  const scene = new Scene({ version: 1, ops: [] });
  const moving = { ...box };
  const links = new BoardConnectors({
    scene,
    boxOf(key) {
      return key === "board:novel" ? moving : { ...box, x: 200 };
    },
    drawGroup(id, draw, meta = {}) {
      recordGroup(scene, { id, draw, meta, recorder: {} }, {});
    },
  });
  recordGroup(
    scene,
    {
      id: "novel",
      draw(ctx) {
        ctx.fillRect(0, 0, 100, 50);
      },
      recorder: {},
      meta: { interfaces: [{ ...offer, data: { ...data, onDelete } }] },
    },
    {},
  );
  const id = links.connect(
    {
      from: { key: "board:novel", point: { x: 97, y: 26 } },
      to: { key: "board:plain", point: { x: 250, y: 25 } },
    },
    { color: "black", style: { path: "straight", gap: 0 } },
  );
  return { links, moving, read: () => fromMeta(scene.getGroup(id)?.meta) };
}

test("an unknown package can expose a named port opposite an ordinary box", () => {
  const { links, moving, read } = fixture("detach");
  expect(read()?.from).toEqual({
    key: "board:novel",
    attachment: { ...CONNECTABLE, port: "jack" },
    x: 100,
    y: 25,
  });
  expect(read()?.to).toEqual({ key: "board:plain", x: 200, y: 25 });
  links.clear();
  moving.y = 80;
  links.adopt();
  expect(read()?.from.y).toBe(105);
  moving.width = 110;
  links.follow();
  links.removing(["novel"]);
  expect(read()?.from).toEqual({ x: 110, y: 105 });
});

test("a retained connection keeps the key through deletion", () => {
  const { links, read } = fixture("retain");
  links.removing(["novel"]);
  expect(read()?.from.attachment?.port).toBe("jack");
  expect(read()?.from.key).toBe("board:novel");
});
