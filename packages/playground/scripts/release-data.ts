// Packs the data files the Playground imports for their URL into Animanta
// editor release assets (see src/world/release-data.ts for how they are read).
// The plugin points each such import at `release-data:<name>` and remembers
// the file; `assets()` then gzips, encodes and splits each one.
import type { BunPlugin } from "bun";
import { basename } from "node:path";

import { Z85 } from "../src/world/release-data";

/** Imports of these kinds are files the Playground fetches. */
const DATA_FILE = /\.(?:txt|bin|glb|wasm)$/u;

/** The longest part, in Z85 characters: a multiple of 5 under the 4 MiB asset limit. */
const PART = 3_600_000;

/**
 * Z85 text for `bytes`, padded with zeros to a multiple of 4. It is denser
 * than base64 and has no quote or backslash, so it sits in a string as is.
 */
export function encodeZ85(bytes: Uint8Array): string {
  const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
  padded.set(bytes);
  const view = new DataView(padded.buffer);
  const letters: string[] = [];
  for (let offset = 0; offset < padded.length; offset += 4) {
    let value = view.getUint32(offset);
    const group: string[] = [];
    for (let place = 0; place < 5; place += 1) {
      group.unshift(Z85[value % 85] ?? "");
      value = Math.floor(value / 85);
    }
    letters.push(group.join(""));
  }
  return letters.join("");
}

export interface DataAsset {
  readonly path: string;
  readonly text: string;
}

export class ReleaseData {
  private readonly files = new Map<string, string>();

  /** Adds a file by name, as the release build does for Havok's WebAssembly. */
  add(name: string, path: string): void {
    const known = this.files.get(name);
    if (known !== undefined && known !== path) {
      throw new Error(`Two data files are named ${name}: ${known} and ${path}`);
    }
    this.files.set(name, path);
  }

  plugin(): BunPlugin {
    return {
      name: "release-data",
      setup: (build) => {
        build.onLoad({ filter: DATA_FILE }, ({ path }) => {
          const name = basename(path);
          this.add(name, path);
          return {
            loader: "js",
            contents: `export default ${JSON.stringify(`release-data:${name}`)};`,
          };
        });
      },
    };
  }

  /** Each file as an index script and its parts. */
  async assets(): Promise<DataAsset[]> {
    const made: DataAsset[] = [];
    for (const [name, path] of this.files) {
      const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
      const zipped = Bun.gzipSync(bytes, { level: 9 });
      const encoded = encodeZ85(zipped);
      const parts = Math.ceil(encoded.length / PART);
      made.push({
        path: `data/${name.toLowerCase()}.js`,
        text: `export const parts = ${String(parts)};\nexport const length = ${String(zipped.length)};\n`,
      });
      for (let index = 0; index < parts; index += 1) {
        const data = encoded.slice(index * PART, (index + 1) * PART);
        made.push({
          path: `data/${name.toLowerCase()}.${String(index)}.js`,
          text: `export const data = ${JSON.stringify(data)};\n`,
        });
      }
    }
    return made;
  }
}
