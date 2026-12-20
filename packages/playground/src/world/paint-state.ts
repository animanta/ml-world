// An interior pixel identifies a fill across renderers, even if rasterizing
// the original painting gives the connected regions different numbers.
export type Fills = Record<string, boolean>;

export function isFills(value: unknown): value is Fills {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([key, filled]) =>
        /^(0|[1-9]\d{0,4})$/u.test(key) && Number(key) < 240 * 160 && typeof filled === "boolean",
    )
  );
}

export function paintedRegions(fills: Fills, labels: ArrayLike<number>) {
  const result = new Set<number>();
  for (const [key, filled] of Object.entries(fills)) {
    const id = labels[Number(key)];
    if (filled && id !== undefined && id >= 0) {
      result.add(id);
    }
  }
  return result;
}

export function toggleFills(
  fills: Fills,
  { labels, keys }: { labels: ArrayLike<number>; keys: readonly number[] },
  ids: readonly number[],
) {
  const painted = paintedRegions(fills, labels);
  const clear = ids.every((id) => painted.has(id));
  const next = { ...fills };
  const selected = new Set(ids);
  for (const key of Object.keys(next)) {
    const id = labels[Number(key)];
    if (id !== undefined && selected.has(id)) {
      Reflect.deleteProperty(next, key);
    }
  }
  if (clear) {
    return next;
  }
  for (const id of ids) {
    const key = keys[id];
    if (key !== undefined) {
      next[String(key)] = true;
    }
  }
  return next;
}
