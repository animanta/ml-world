// The release builder injects these SDK exports from the selected Shell checkout.
interface Parent {
  parentOrigin: string;
}

interface Channel {
  dispose(): void;
}

interface Match {
  id: string;
  label: string;
}

interface Entry {
  name: string | null;
  revision: number;
  canRename: boolean;
}

interface Material {
  fileId: string;
  mediaType: string;
  size: number;
  sha256: string;
}

export type Selection =
  | { status: "selected"; file: Material }
  | { status: "cancelled" | "forbidden" | "stale" | "unsupported" | "unavailable" };

type Picker = Parent & { accept: string[] };

export interface WorldSdk {
  discoverHost(parentOrigin: string): Promise<{ contentsIcons?: number }>;
  connectContents(options: Parent & { select(id: string): boolean }): Channel & {
    update(rows: (Match & { parentId: string | null; iconPath?: string })[], active?: string): void;
    activate(id?: string): void;
  };
  connectDocumentSearch(
    options: Parent & {
      find(query: string, signal: AbortSignal): Match[];
      select(id: string): void;
    },
  ): Channel & { invalidate(): void };
  connectEntryName(
    options: Parent & { changed(entry: Entry): void },
  ): Channel & { rename(name: string, revision: number): Promise<string> };
  chooseMaterialFile(options: Picker): Promise<Selection>;
  onMaterialFileDrop(options: Picker, receive: (selection: Selection) => void): () => void;
  streamMaterialFile(
    connection: unknown,
    file: Material,
    signal: AbortSignal,
  ): ReadableStream<Uint8Array<ArrayBuffer>>;
  saveFile(
    options: Parent & { filename: string; mediaType: string; bytes: Blob },
  ): Promise<{ status: string }>;
}
