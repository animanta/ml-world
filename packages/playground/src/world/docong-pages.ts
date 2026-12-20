import type { Table, TableNode } from "ml-collab-codec";

interface Block {
  id: string;
  heading: boolean;
  pageBreak: boolean;
  text: string;
}

const branches = new Set([
  "dg-document",
  "dg-template",
  "dg-body",
  "dg-section",
  "dg-list",
  "dg-table",
  "dg-row",
  "dg-cell",
]);

const blocks = new Set(["dg-heading", "dg-paragraph", "dg-item"]);

const inline = new Set(["dg-span", "dg-hyperlink"]);

function content(table: Table, row: TableNode): string {
  return row.children
    .map((id) => {
      const part = table.get(id);
      if (part?.tag === "#text") {
        return typeof part.props.value === "string" ? part.props.value : "";
      }
      return part && inline.has(part.tag) ? content(table, part) : " ";
    })
    .join("");
}

// Only read static body prose. Drafts, comments, answers and conditional alternatives
// are not part of the reading view.
function* prose(table: Table, id: string): Generator<Block> {
  const row = table.get(id);
  if (!row) {
    return;
  }
  if (blocks.has(row.tag) && row.persisted) {
    yield {
      id,
      heading: row.tag === "dg-heading",
      pageBreak: row.props.pageBreakBefore === true,
      text: content(table, row),
    };
  }
  if (branches.has(row.tag)) {
    for (const child of row.children) {
      yield* prose(table, child);
    }
  }
}

export interface Word {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  heading: boolean;
}

// A locator, not a copy of the quote. Count duplicates so inserting another
// occurrence invalidates the old link rather than silently choosing a sibling.
function key(text: string) {
  let hash = 14695981039346656037n;
  for (const char of text.normalize()) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0) ?? 0)) * 1099511628211n);
  }
  return hash.toString(36);
}

function* tokens(block: Block) {
  const words = block.text.normalize().match(/\S+/gu) ?? [];
  const totals = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const text of words) {
    totals.set(text, (totals.get(text) ?? 0) + 1);
  }
  for (const text of words) {
    const index = seen.get(text) ?? 0;
    seen.set(text, index + 1);
    const id = JSON.stringify([block.id, key(text), totals.get(text), index]);
    yield { text, id, heading: block.heading };
  }
}

const metrics =
  typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");

export function face(heading: boolean) {
  return heading ? "bold 18px system-ui" : "16px Georgia";
}

function measure(text: string, heading: boolean) {
  if (!metrics) {
    return Math.min(370, text.length * 9);
  }
  metrics.font = face(heading);
  return Math.min(370, Math.max(3, Math.ceil(metrics.measureText(text).width)));
}

class Layout {
  private pages: Word[][] = [];

  private page: Word[] = [];

  private y = -179;

  private finish() {
    if (this.page.length) {
      this.pages.push(this.page);
    }
    this.page = [];
    this.y = -179;
  }

  add(block: Block) {
    if (block.pageBreak) {
      this.finish();
    }
    let x = -187;
    for (const token of tokens(block)) {
      const width = measure(token.text, token.heading);
      if (x + width > 187) {
        x = -187;
        this.y += 23;
      }
      if (this.y > 164) {
        this.finish();
      }
      this.page.push({ ...token, x, y: this.y, width });
      x += width + 6;
    }
    this.y += 32;
  }

  result() {
    this.finish();
    return this.pages;
  }
}

export function pagesOf(table: Table) {
  const layout = new Layout();
  for (const block of prose(table, "$root")) {
    layout.add(block);
  }
  return layout.result();
}
