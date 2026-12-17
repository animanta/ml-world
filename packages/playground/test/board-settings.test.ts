import { expect, test } from "bun:test";
import {
  addBoardSample,
  readLegacyLayout,
  writePelicanAutoplay,
  readBoardComponent,
  openBoardLayout,
  saveBoardLayout,
} from "../src/world/board-layout";

test("legacy Pelican settings, wrapped copies and a shape field survive a World round trip", () => {
  const layout = readLegacyLayout(
    JSON.stringify({ version: 1, icons: { pelican: { x: 10, y: 25 } } }),
  );
  writePelicanAutoplay(layout, false);
  const position = { x: 10, y: 30 };
  const component = "Text around shapes";
  const flow = { margin: 4, fontSize: 16 };
  addBoardSample(layout, { id: "sample:first", component, position, flow });
  addBoardSample(layout, { id: "sample:second", component, position });
  addBoardSample(layout, { id: "sample:field", component: "10,000 shapes", position });
  flow.margin = 20;
  const opened = openBoardLayout(saveBoardLayout(layout));
  expect(opened).toEqual(layout);
  expect(readBoardComponent(opened, "icons:pelican")?.autoplay).toBe(false);
  expect(opened.samples["sample:first"]?.flow?.margin).toBe(4);
  expect(opened.samples["sample:second"]?.flow).toBeUndefined();
  expect(() => {
    writePelicanAutoplay(opened, "yes");
  }).toThrow();
  expect(() =>
    addBoardSample(opened, {
      id: "sample:invalid",
      component,
      position,
      flow: { ...flow, fontSize: 35 },
    }),
  ).toThrow();
});
