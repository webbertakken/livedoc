// The check every markup builder's tests share (docs/specs/006-document/document-structure.md "Markup is written
// escaped"): each field a renderer reads is given text that would end an attribute or open an element, and the
// output must hold it escaped or not at all. Tests only.

const MARK = 'fuzzed-field';
const TEXT = `${MARK}"'><fuzzed>`;

/** The quote open at `at` in the tag that starts at `from`. */
function openQuote(out: string, from: number, at: number): string {
  let quote = '';
  for (const char of out.slice(from, at))
    if (quote ? char === quote : char === '"' || char === "'") quote = quote ? '' : char;
  return quote;
}

/** Whether the text came out as an element of its own, or past the end of the attribute it stands in. */
function isRaw(out: string): boolean {
  if (out.includes('<fuzzed')) return true;
  for (let at = out.indexOf(MARK); at !== -1; at = out.indexOf(MARK, at + 1)) {
    const tag = out.lastIndexOf('<', at);
    // Between tags a quote is only a quote.
    if (tag <= out.lastIndexOf('>', at)) continue;
    const after = out.slice(at + MARK.length, at + MARK.length + '&quot;'.length + 1);
    const quote = openQuote(out, tag, at);
    if (!quote || (quote === '"' ? /^"/ : /^("|&quot;)?'/).test(after)) return true;
  }
  return false;
}

type Path = readonly string[];

// What a field may hold instead of its value: the text, and the text one level down in a list or an object.
const VALUES: readonly unknown[] = [
  TEXT,
  [TEXT],
  [[TEXT]],
  [{ id: TEXT, text: TEXT, label: TEXT, name: TEXT, value: TEXT, color: TEXT, kind: TEXT }],
  { id: TEXT, text: TEXT, label: TEXT, name: TEXT, value: TEXT, color: TEXT, kind: TEXT },
];

// What JSON holds: a Map, a class or a Uint8Array beside the content is handed over as it is.
function isPlain(v: unknown): v is object {
  if (typeof v !== 'object' || v === null) return false;
  return Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype;
}

/** The paths `render` reads in `input`, those it holds and those it does not, list items by index. */
function pathsRead(input: object, render: (input: never) => unknown): Path[] {
  const seen = new Map<string, Path>();
  const watchers = new WeakMap<object, unknown>();
  const watch = (value: object, path: Path): unknown => {
    const known = watchers.get(value);
    if (known) return known;
    const watcher = new Proxy(value, {
      get(target, key, receiver) {
        const field: unknown = Reflect.get(target, key, receiver);
        if (typeof key === 'symbol' || typeof field === 'function' || key === 'length')
          return field;
        if (Array.isArray(target) && !(key in target)) return field;
        const at = [...path, key];
        seen.set(at.join('\n'), at);
        return isPlain(field) ? watch(field, at) : field;
      },
    });
    watchers.set(value, watcher);
    return watcher;
  };
  render(watch(input, []) as never);
  return [...seen.values()];
}

function withValue(input: unknown, path: Path, value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const copy: Record<string, unknown> = Array.isArray(input)
    ? (input.slice() as unknown as Record<string, unknown>)
    : { ...(input as Record<string, unknown>) };
  copy[key] = withValue(copy[key], rest, value);
  return copy;
}

export type FuzzResult = {
  /** The fields whose text came out raw, as dotted paths. */
  raw: string[];
  /** How many outputs were checked: a fuzz that renders nothing proves nothing. */
  renders: number;
};

/**
 * Renders `input` once for every field `render` reads and every value above, and names the fields that came out raw.
 * A render that throws wrote nothing. `skip` leaves out the fields whose value picks the renderer (`type`, `shape`).
 */
export function fuzzMarkup<T extends object>(
  input: T,
  render: (input: T) => string,
  skip: readonly string[] = [],
): FuzzResult {
  const raw = new Set<string>();
  let renders = 0;
  for (const path of pathsRead(input, render)) {
    if (skip.includes(path.at(-1)!)) continue;
    for (const value of VALUES) {
      let out: string;
      try {
        out = render(withValue(input, path, value) as T);
      } catch {
        continue;
      }
      renders += 1;
      if (isRaw(out)) raw.add(path.join('.'));
    }
  }
  return { raw: [...raw], renders };
}
