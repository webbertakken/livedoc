// A side of a merge as what it means, not how its file spelled it (docs/specs/027-repositories/native-files.md "A text
// document", both moved): a style by its name, not the id a file gave it; a list place by its level and what the list
// draws there, not the list's id; what the model keeps as it came (an office app's own XML, its automatic styles'
// names) and empty values left out. So a file saved again in an office app, unchanged, reads as it did.
import * as Y from 'yjs';
import { stableKey } from '../compare/compare-tokens';
import { RUN_KEPT_MARK, TEXT_STYLE_MARK } from '../live/live-names';
import type { Block } from '../model/blocks';
import type { ListDefinition, ListPlace } from '../model/lists';
import type { Style, StyleDefaults } from '../model/styles';
import type { TextDocument } from '../model/text-document';

/** What a side's ids mean: its styles and lists. */
export type SideNames = {
  readonly styles: ReadonlyMap<string, Style>;
  readonly lists: Readonly<Record<string, ListDefinition>>;
  readonly defaults: StyleDefaults;
};

export const sideNamesOf = (document: TextDocument): SideNames => ({
  styles: new Map(document.styles.map((s) => [s.id, s])),
  lists: document.lists,
  defaults: document.defaults,
});

/** What a paragraph is when nothing says otherwise: an office app may say so outright. */
const IMPLICIT_PARAGRAPH: Readonly<Record<string, unknown>> = {
  align: 'start',
  indentStart: 0,
  indentEnd: 0,
  indentFirst: 0,
  spaceBefore: 0,
  spaceAfter: 0,
  keepWithNext: false,
  keepTogether: false,
  pageBreakBefore: false,
  columnBreakBefore: false,
};

export type Formatting = {
  readonly paragraph: Record<string, unknown>;
  readonly text: Record<string, unknown>;
};

/** What a style gives its text: the defaults, then each parent's, then its own; a loop of parents read once. */
export function effectiveOf(
  names: SideNames,
  id: string | undefined,
  seen: ReadonlySet<string> = new Set(),
): Formatting {
  const style = id === undefined || seen.has(id) ? undefined : names.styles.get(id);
  if (!style)
    return {
      paragraph: { ...IMPLICIT_PARAGRAPH, ...names.defaults.paragraph },
      text: { ...names.defaults.text },
    };
  const parent = effectiveOf(names, style.parent, new Set([...seen, id!]));
  return {
    paragraph: { ...parent.paragraph, ...style.paragraph },
    text: { ...parent.text, ...style.text },
  };
}

/** `props` without what the style already gives. */
function beyondStyle(props: unknown, given: Record<string, unknown>): unknown {
  if (!props || typeof props !== 'object') return props;
  return Object.fromEntries(
    Object.entries(props as Record<string, unknown>).filter(
      ([k, v]) => stableKey(withoutKept(v)) !== stableKey(withoutKept(given[k])),
    ),
  );
}

/** Attributes the model keeps as they came: never a change of their own. */
const KEPT = new Set(['kept', RUN_KEPT_MARK]);

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);

/**
 * How finely a length is told apart, in points: an office app saves a length through its own unit, so 6pt comes back
 * as 6.012pt, and splits a width into whole twips, so 234pt comes back as 233.9pt (default). Safe range: 0.1-1.
 */
export const MERGE_LENGTH_PRECISION_PT = 0.5;

/** The value with every `kept` field left out, at any depth, empty fields with them, and lengths to half a point. */
export function withoutKept(value: unknown): unknown {
  if (typeof value === 'number')
    return Math.round(value / MERGE_LENGTH_PRECISION_PT) * MERGE_LENGTH_PRECISION_PT;
  if (Array.isArray(value)) return value.map(withoutKept);
  if (!value || typeof value !== 'object' || value instanceof Uint8Array) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => {
      if (KEPT.has(k)) return [];
      const kept = withoutKept(v);
      return isEmpty(kept) ? [] : [[k, kept]];
    }),
  );
}

const styleName = (names: SideNames, id: unknown): unknown =>
  typeof id === 'string' ? (names.styles.get(id)?.name ?? id) : id;

/**
 * A list place as the level and what the list draws at it; a bullet by its kind, as an office app may save the same
 * bullet as another character of a symbol font.
 */
function listMeaning(names: SideNames, place: ListPlace) {
  const drawn = names.lists[place.id]?.levels[place.level];
  return {
    level: place.level,
    checked: place.checked,
    restart: place.restart,
    draws: withoutKept(
      drawn?.kind === 'bullet' ? { ...drawn, bullet: undefined } : (drawn ?? null),
    ),
  };
}

/** An element's or a run's attributes as they mean. */
export function normalAttributes(
  attributes: Readonly<Record<string, unknown>>,
  names: SideNames,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const style = typeof attributes.style === 'string' ? effectiveOf(names, attributes.style) : null;
  for (const [key, value] of Object.entries(attributes)) {
    if (KEPT.has(key)) continue;
    const meant =
      style && (key === 'props' || key === 'text')
        ? withoutKept(beyondStyle(value, key === 'props' ? style.paragraph : style.text))
        : key === 'style'
          ? styleName(names, value)
          : key === TEXT_STYLE_MARK
            ? styleName(names, (value as { id?: unknown } | null)?.id)
            : key === 'list' && value && typeof value === 'object'
              ? listMeaning(names, value as ListPlace)
              : withoutKept(value);
    if (!isEmpty(meant)) out[key] = meant;
  }
  return out;
}

/** A node's whole meaning as text: its name, attributes (but `omit`'s) and children, runs with their formatting. */
export function normalKey(
  node: Y.XmlElement | Y.XmlText | Y.XmlHook,
  names: SideNames,
  omit: ReadonlySet<string> = new Set(),
): string {
  if (node instanceof Y.XmlText)
    return stableKey(
      (node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).map((op) => ({
        insert: op.insert,
        attributes: normalAttributes(op.attributes ?? {}, names),
      })),
    );
  if (!(node instanceof Y.XmlElement)) return '';
  return stableKey([
    node.nodeName,
    withoutPaths(normalAttributes(node.getAttributes(), names), omit),
    node.toArray().map((child) => normalKey(child, names, omit)),
  ]);
}

/** A style as it means: its kind, and the formatting it gives with its parents and the defaults. */
export const styleMeaning = (style: Style, names: SideNames): string =>
  stableKey({ family: style.family, ...(withoutKept(effectiveOf(names, style.id)) as object) });

/** Blocks as they read in a header, a footer, a note or another tab: each paragraph's style, words and marks. */
export const blocksMeaning = (blocks: readonly Block[], names: SideNames): unknown =>
  blocks.map((block) =>
    block.type === 'paragraph'
      ? [
          styleName(names, block.style),
          block.inlines.map((i) =>
            i.type === 'run' ? [i.text, withoutKept(i.props)] : i.type === 'kept' ? null : i.type,
          ),
        ]
      : block.type === 'table'
        ? block.rows.map((row) => row.cells.map((cell) => blocksMeaning(cell.blocks, names)))
        : block.type === 'kept'
          ? null
          : block.type,
  );

/** The attributes without each of `paths` (`props.padding` reaches into `props`). */
function withoutPaths(attributes: Record<string, unknown>, paths: ReadonlySet<string>) {
  const out = { ...attributes };
  for (const path of paths) {
    const [key, inner] = path.split('.') as [string, string | undefined];
    const value = out[key];
    if (inner === undefined) delete out[key];
    else if (value && typeof value === 'object') {
      const { [inner]: _, ...rest } = value as Record<string, unknown>;
      if (Object.keys(rest).length > 0) out[key] = rest;
      else delete out[key];
    }
  }
  return out;
}

/**
 * What a table says told apart only where both sides say it, anywhere in the table: an office app writes an indent of
 * its own and its cells' default margins on a table that had none (Word's cell margin), as it writes a header's
 * distance.
 */
export const SAID_BY_BOTH = ['indent', 'props.padding'] as const;

/** Whether the path is said anywhere in the element or below it. */
function says(node: Y.XmlElement, path: string): boolean {
  const [key, inner] = path.split('.') as [string, string | undefined];
  const value = node.getAttribute(key) as unknown;
  const said =
    inner === undefined
      ? value !== undefined
      : !!value &&
        typeof value === 'object' &&
        (value as Record<string, unknown>)[inner] !== undefined;
  return said || node.toArray().some((child) => child instanceof Y.XmlElement && says(child, path));
}

/** The paths of `SAID_BY_BOTH` one of a pair of blocks leaves unsaid. */
export const unsaidOf = (a: Y.XmlElement, b: Y.XmlElement): Set<string> =>
  new Set(SAID_BY_BOTH.filter((path) => !says(a, path) || !says(b, path)));
