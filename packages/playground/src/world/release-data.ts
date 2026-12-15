// Data files in the Animanta editor release. The editor's frame may load
// scripts from its release but may not fetch, so each data file the
// Playground fetches (the world map, the books, Havok's WebAssembly) ships
// gzipped and Z85-encoded as script assets: `data/<name>.js` (in lowercase) says how many
// parts there are, and `data/<name>.<n>.js` holds each part, as no release
// asset may be larger than 4 MiB. The build points each data import at
// `release-data:<name>`, and fetching that address reads the parts.

/** The Z85 alphabet: 85 letters with no quote or backslash. */
export const Z85 =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";

/** The bytes of Z85 `text`, cut to `length`. */
export function decodeZ85(text: string, length: number): Uint8Array {
  const values = new Map(
    [...Array(Z85.length).keys()].map((index) => [Z85.charCodeAt(index), index]),
  );
  const bytes = new Uint8Array((text.length / 5) * 4);
  const view = new DataView(bytes.buffer);
  for (let offset = 0; offset < text.length; offset += 5) {
    let value = 0;
    for (let place = 0; place < 5; place += 1) {
      value = value * 85 + (values.get(text.charCodeAt(offset + place)) ?? 0);
    }
    view.setUint32((offset / 5) * 4, value);
  }
  return bytes.subarray(0, length);
}

/** The address the release build gives a data file in place of its URL. */
const RELEASE_DATA = "release-data:";

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  txt: "text/plain; charset=utf-8",
  wasm: "application/wasm",
  glb: "model/gltf-binary",
};

async function load<T>(path: string): Promise<T> {
  return (await import(new URL(path, import.meta.url).href)) as T;
}

/** A data file's bytes, read from its parts beside the editor's script. */
async function releaseBytes(name: string): Promise<Uint8Array> {
  // Shell takes only lowercase asset paths.
  const file = name.toLowerCase();
  const { parts, length } = await load<{ parts: number; length: number }>(`./data/${file}.js`);
  const encoded = await Promise.all(
    [...Array(parts).keys()].map(async (index) =>
      load<{ data: string }>(`./data/${file}.${String(index)}.js`).then(({ data }) => data),
    ),
  );
  const zipped = decodeZ85(encoded.join(""), length);
  const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function addressOf(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

/** Makes `fetch` answer `release-data:` addresses from the release's data parts. */
export function serveReleaseData(): void {
  const network = globalThis.fetch.bind(globalThis);
  const served = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const address = addressOf(input);
    if (!address.startsWith(RELEASE_DATA)) {
      return network(input, init);
    }
    const name = address.slice(RELEASE_DATA.length);
    const extension = name.slice(name.lastIndexOf(".") + 1);
    const type = MEDIA_TYPES[extension] ?? "application/octet-stream";
    return new Response(await releaseBytes(name), { headers: { "content-type": type } });
  };
  globalThis.fetch = served as typeof fetch;
}
