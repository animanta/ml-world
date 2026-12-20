import { Components, EventRouter, RecordingContext, Scene, replayDocument } from "canvas-ir";
import { matchesPin, projectWorld, worldSchema } from "@canvas-ir/world-document";
import type {
  ElementAnchor,
  ElementPackage,
  MountContext,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { MillionRows, tableHeaders } from "../table-demo";
import { BOARD_COMPONENTS } from "./board-components";
import { BOARD_PROFILE } from "./board-state";

function source(table: Table) {
  const world = projectWorld(table);
  if (!world.ok || world.value.profile !== BOARD_PROFILE) {
    return undefined;
  }
  return supportsTable(world.value) ? world.value : undefined;
}

function supportsTable(world: WorldSnapshot) {
  const window = world.entities.get("windows:table");
  const pin = window?.componentId && world.components.get(window.componentId);
  const declaration = BOARD_COMPONENTS.find((item) => item.name === "canvas-ir.board.window");
  return (
    window?.parameters?.demo === "table" && !!pin && !!declaration && matchesPin(pin, declaration)
  );
}

export function singleTable(table: Table) {
  const world = source(table);
  return (
    !!world &&
    [...world.entities.values()].every(
      (item) => item.id === "windows:table" || item.id === "icons:table",
    )
  );
}

class TableView {
  private readonly scene = new Scene({ version: 1, ops: [] });

  private readonly table: MillionRows;

  private readonly scale: number;

  private readonly stop: () => void;

  private available = false;

  constructor(private readonly context: MountContext) {
    const router = new EventRouter(this.scene);
    const components = new Components(this.scene, router);
    this.table = new MillionRows(this.scene, router, {
      components: () => components,
      render() {},
      log() {},
      embedded: true,
    });
    const width = context.parameters.width;
    this.scale = (typeof width === "number" && width > 0 ? width : 420) / this.table.bounds.width;
    this.read();
    this.stop = context.document.subscribe(() => {
      this.read();
      context.changed();
    });
  }

  private read() {
    const world = source(this.context.document.table());
    this.available = !!world;
    const order = world?.parameters?.tableOrder;
    this.table.applyOrder(typeof order === "string" ? order : "");
  }

  space() {
    const { width, height } = this.table.bounds;
    return { x: (width * this.scale) / 2, y: (height * this.scale) / 2 };
  }

  nodes() {
    return [];
  }

  anchors(): ElementAnchor[] {
    const { document, mode } = this.context;
    if (!this.available || mode !== "edit" || !document.writable) {
      return [];
    }
    const { x, y } = this.space();
    return tableHeaders.map(({ key, width, height, x: left, y: top }) => {
      const position = { x: left * this.scale - x, y: y - top * this.scale };
      return {
        id: "column-" + key,
        position,
        extent: { x: (width * this.scale) / 2, y: (height * this.scale) / 2 },
        move: "fixed",
        activate: () => {
          document.edit((builder) => {
            if (source(builder.current())) {
              builder.set(ROOT_ID, ["parameters", "tableOrder"], this.table.nextOrder(key));
            }
          });
        },
      };
    });
  }

  draw() {
    const ctx = new RecordingContext();
    const { x, y, width, height } = this.table.bounds;
    const scale = this.scale;
    if (this.available) {
      replayDocument(ctx, this.scene.document, {
        view: {
          a: scale,
          b: 0,
          c: 0,
          d: scale,
          e: -scale * (x + width / 2),
          f: -scale * (y + height / 2),
        },
      });
    } else {
      ctx.scale(scale, scale);
      ctx.textAlign = "center";
      ctx.font = "24px system-ui";
      ctx.fillText("Table unavailable", 0, 0);
    }
    return { space: ctx.getDocument() };
  }

  edit() {
    return { ok: false as const, reason: "Choose a column header to sort." };
  }

  dispose() {
    this.stop();
    this.table.close();
  }
}

export const tableView: ElementPackage = {
  declaration: {
    name: "canvas-ir.table-view",
    declaration: "1.0.0",
    implementation: "1.0.0",
    properties: {
      type: "object",
      properties: { width: { type: "number", exclusiveMinimum: 0 }, deskScale: { type: "number" } },
      required: ["width"],
      additionalProperties: false,
    },
  },
  formats: [worldSchema.id],
  modes: ["edit", "present", "render"],
  mount: (context) => new TableView(context),
};
