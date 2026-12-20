import { RecordingContext } from "canvas-ir";
import type { DocumentSchemaDefinition } from "ml-collab-codec";
import type {
  ElementAnchor,
  ElementPackage,
  MountContext,
  WorldProvider,
} from "@canvas-ir/world-document";
import { pagesOf, face } from "./docong-pages";
import type { Word } from "./docong-pages";
import schema from "./docong-v5.json";

// The schema is the catalog's Docong v5 definition. Sizes below are reader pixels.
const units = 320;

function half(x: number, y: number) {
  return { x: x / units, y: y / units };
}

const pageSize = half(210, 250);

const stickerSize = half(113, 52);

function area(id: string, x: number, y: number): ElementAnchor {
  return { id, position: half(x, -y), extent: half(43, 16), move: "fixed" };
}

function wordAnchor(word: Word): ElementAnchor {
  return {
    ...area(word.id, word.x + word.width / 2, word.y),
    extent: half(word.width / 2, 10),
    offer: { parameters: { quote: word.id }, extent: stickerSize },
  };
}

function paper(sticker: boolean) {
  const ctx = new RecordingContext();
  ctx.scale(1 / units, 1 / units);
  ctx.textBaseline = "middle";
  ctx.fillStyle = sticker ? "#fff0af" : "#fffdf7";
  if (sticker) {
    ctx.fillRect(-113, -52, 226, 104);
  } else {
    ctx.fillRect(-210, -250, 420, 500);
  }
  return ctx;
}

function quote(word: Word | undefined) {
  const ctx = paper(true);
  ctx.fillStyle = "#453518";
  ctx.font = "bold 21px Georgia";
  ctx.fillText(word ? "“" + word.text + "”" : "Word unavailable", -96, -10, 192);
  ctx.font = "bold 13px system-ui";
  ctx.fillStyle = "#235580";
  ctx.fillText(word ? "Show in document" : "Source changed", -96, 26);
  return ctx.getDocument();
}

function pageText(ctx: RecordingContext, words: Word[], focus: string) {
  for (const word of words) {
    if (word.id === focus) {
      ctx.fillStyle = "#ffe496";
      ctx.fillRect(word.x - 2, word.y - 10, word.width + 4, 20);
    }
    ctx.fillStyle = "#172a38";
    ctx.font = face(word.heading);
    ctx.fillText(word.text, word.x, word.y, word.width);
  }
}

class Reader {
  private pages: Word[][] = [];

  private index = 0;

  private focus = "";

  private readonly stop: () => void;

  constructor(private readonly context: MountContext) {
    this.load();
    const initial = context.parameters.start;
    if (typeof initial === "string" && this.find(initial) >= 0) {
      this.index = this.find(initial);
      this.focus = initial;
    }
    this.stop = context.document.subscribe(() => {
      this.load();
      context.changed();
    });
  }

  private load() {
    this.pages = pagesOf(this.context.document.table());
    const anchor = this.fixed ?? this.sticker;
    if (anchor) {
      this.index = this.find(anchor);
    } else {
      this.index = Math.min(this.index, Math.max(0, this.pages.length - 1));
    }
  }

  private get fixed() {
    const { page } = this.context.parameters;
    return typeof page === "string" ? page : undefined;
  }

  private get sticker() {
    const { quote } = this.context.parameters;
    return typeof quote === "string" ? quote : undefined;
  }

  private get words() {
    return this.pages[this.index] ?? [];
  }

  private find(id: string) {
    return this.pages.findIndex((words) => words.some((word) => word.id === id));
  }

  focusAnchor(id: string) {
    if (this.sticker || this.fixed) {
      return false;
    }
    const page = this.find(id);
    if (page < 0) {
      return false;
    }
    this.focus = id;
    this.index = page;
    this.context.changed();
    return true;
  }

  space() {
    return this.sticker ? stickerSize : pageSize;
  }

  nodes() {
    return [];
  }

  private turn(step: number) {
    this.index += step;
    this.focus = "";
    this.context.changed();
  }

  anchors(): ElementAnchor[] {
    if (this.sticker) {
      return this.index < 0
        ? []
        : [
            {
              ...area("source", 0, 26),
              extent: half(98, 16),
              follow: this.sticker,
              open: { parameters: { start: this.sticker }, extent: pageSize },
            },
          ];
    }
    const anchors = this.words.map(wordAnchor);
    if (!this.fixed && this.words[0]) {
      anchors.push({
        ...area("pin", 136, 219),
        extent: half(60, 17),
        open: { parameters: { page: this.words[0].id }, extent: pageSize },
      });
      if (this.index > 0) {
        anchors.push({
          ...area("back", -150, 219),
          activate: () => {
            this.turn(-1);
          },
        });
      }
      if (this.index + 1 < this.pages.length) {
        anchors.push({
          ...area("next", -45, 219),
          activate: () => {
            this.turn(1);
          },
        });
      }
    }
    return anchors;
  }

  draw() {
    if (this.sticker) {
      return { space: quote(this.words.find((word) => word.id === this.sticker)) };
    }
    const ctx = paper(false);
    ctx.font = "bold 13px system-ui";
    ctx.fillStyle = "#205780";
    ctx.fillText(this.fixed ? "DOCONG   /   PINNED PAGE" : "DOCONG   /   READER", -187, -220);
    ctx.textAlign = "right";
    if (this.words.length) {
      ctx.fillText(String(this.index + 1) + " / " + String(this.pages.length), 187, -220);
    }
    ctx.textAlign = "left";
    if (!this.words.length) {
      ctx.fillText(this.fixed ? "Page anchor unavailable" : "No static body text", -187, 0);
    } else {
      this.footer(ctx);
      pageText(ctx, this.words, this.focus);
    }
    return { space: ctx.getDocument() };
  }

  private footer(ctx: RecordingContext) {
    ctx.font = "12px system-ui";
    ctx.fillText("Drag a word out to quote it. Use a connector to link it.", -187, 188, 374);
    if (!this.fixed) {
      ctx.font = "bold 14px system-ui";
      if (this.index > 0) {
        ctx.fillText("‹ Previous", -187, 219);
      }
      if (this.index + 1 < this.pages.length) {
        ctx.fillText("Next ›", -68, 219);
      }
      ctx.fillText("Pin this page", 90, 219);
    }
  }

  edit() {
    return { ok: false as const, reason: "Edit text in Docong." };
  }

  dispose() {
    this.stop();
  }
}

const reader: ElementPackage = {
  declaration: {
    name: "docong.reader",
    declaration: "1.0.0",
    implementation: "1.0.0",
    properties: {
      type: "object",
      properties: {
        quote: { type: "string" },
        page: { type: "string" },
        start: { type: "string" },
        deskScale: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  formats: [schema.id],
  modes: ["edit", "present", "render"],
  mount: (context) => new Reader(context),
};

export const docong: WorldProvider = {
  format: schema.id,
  kind: "reader",
  definition: schema as DocumentSchemaDefinition,
  pair: { formatId: schema.id, schemaVersion: schema.version },
  element: reader,
  elements: [reader],
  deskUnitsPerMeter: units,
};
