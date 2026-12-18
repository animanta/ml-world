import { worldIcons } from "./shell-icons";
import type { WorldSdk } from "./shell-sdk";

export interface Destination {
  key: string;
  label: string;
  parent?: string;
  textOnly?: boolean;
  icon?: keyof typeof worldIcons;
}

function matches(items: Map<string, Destination>, query: string, signal: AbortSignal) {
  const result: { id: string; label: string }[] = [];
  const needle = query.toLowerCase();
  for (const [id, item] of items) {
    if (signal.aborted) {
      return [];
    }
    const index = item.label.toLowerCase().indexOf(needle);
    if (index >= 0) {
      const start = Math.max(0, index - Math.min(80, 512 - needle.length));
      result.push({ id, label: item.label.slice(start, start + 512) });
    }
    if (result.length === 50) {
      break;
    }
  }
  return result;
}

export class Navigation {
  private readonly contents;

  private readonly search;

  private items = new Map<string, Destination>();

  private readonly ids = new Map<string, string>();

  private sequence = 0;

  private active: string | undefined;

  private icons = false;

  private disposed = false;

  private signature = "";

  jump: (key: string) => boolean = () => false;

  constructor(
    sdk: Pick<WorldSdk, "connectContents" | "connectDocumentSearch" | "discoverHost">,
    parentOrigin: string,
  ) {
    const select = (id: string) => {
      const item = this.items.get(id);
      if (!item || !this.jump(item.key)) {
        return false;
      }
      this.activate(item.key);
      return true;
    };
    this.contents = sdk.connectContents({ parentOrigin, select });
    this.search = sdk.connectDocumentSearch({
      parentOrigin,
      select,
      find: (query, signal) => matches(this.items, query, signal),
    });
    void sdk.discoverHost(parentOrigin).then(({ contentsIcons }) => {
      if (!this.disposed && contentsIcons === 1) {
        this.icons = true;
        if (this.items.size) {
          this.publish();
        }
      }
    });
  }

  update(entries: Destination[]) {
    const signature = JSON.stringify(entries);
    if (signature === this.signature) {
      return;
    }
    this.signature = signature;
    const items = new Map<string, Destination>();
    for (const item of entries) {
      const id = this.ids.get(item.key) ?? String(++this.sequence);
      if (items.has(id)) {
        continue;
      }
      this.ids.set(item.key, id);
      items.set(id, item);
    }
    for (const [key, id] of this.ids) {
      if (!items.has(id)) {
        this.ids.delete(key);
      }
    }
    this.items = items;
    this.publish();
    this.search.invalidate();
  }

  private iconPath({ icon }: Destination) {
    return this.icons && icon ? { iconPath: worldIcons[icon] } : {};
  }

  private publish() {
    const depths = new Map<string, number>();
    const rows = [];
    for (const [id, item] of this.items) {
      if (item.textOnly || rows.length >= 2000) {
        continue;
      }
      const parent = this.parent(item, depths);
      depths.set(item.key, parent.depth);
      rows.push({
        ...this.iconPath(item),
        id,
        parentId: parent.id,
        label: (item.label.trim() || item.key).slice(0, 1024),
      });
    }
    this.visible = depths;
    if (!depths.has(this.active ?? "")) {
      this.active = undefined;
    }
    this.contents.update(rows, this.ids.get(this.active ?? ""));
  }

  private parent(item: Destination, depths: Map<string, number>) {
    const key = item.parent ?? "";
    const depth = depths.get(key) ?? 0;
    if (!depth || depth >= 16) {
      return { id: null, depth: 1 };
    }
    return { id: this.ids.get(key) ?? null, depth: depth + 1 };
  }

  private visible = new Map<string, number>();

  activate(key?: string) {
    const active = key && this.visible.has(key) ? key : undefined;
    if (this.active !== active) {
      this.active = active;
      this.contents.activate(this.ids.get(active ?? ""));
    }
  }

  dispose() {
    this.disposed = true;
    this.contents.dispose();
    this.search.dispose();
  }
}
