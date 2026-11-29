// The file's formatting carried into the tab (docs/specs/027-repositories/native-files.md "A text document", both
// moved: Styles and lists): a style is the same style on both sides by its name, and one the tab lacks is added, its
// parents first; a list is the tab's list the file's paragraphs share with it, else the file's added as it draws it.
// What the file kept as it came, and suggestions, are never carried.
import * as Y from 'yjs';
import { RUN_KEPT_MARK, SUGGESTION_MARKS, TEXT_STYLE_MARK } from '../live/live-names';
import { readLiveDocument } from '../live/live-read';
import { setLiveStyles } from '../live/live-write';
import type { ListDefinition, ListPlace } from '../model/lists';
import type { Style } from '../model/styles';
import type { TextDocument, TextDocumentFormat } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { stableKey } from '../compare/compare-tokens';
import {
  effectiveOf,
  sideNamesOf,
  withoutKept,
  type Formatting,
  type SideNames,
} from './merge-normal';

/** The paragraph attributes formatting is: its style, list place, own formatting and its mark's text formatting. */
export const PARAGRAPH_FORMATTING = ['style', 'list', 'props', 'text'] as const;

/** A value without the `kept` the file's own XML is held under. */
export function withoutOwnKept(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { kept: _, ...rest } = value as Record<string, unknown>;
  return rest;
}

/**
 * The formatting `wanted` gives beyond what `given` already gives: a style's own, so that under a parent giving `given`
 * it means `wanted`.
 */
export function formattingBeyond(
  wanted: Formatting,
  given: Formatting,
): Pick<Style, 'paragraph' | 'text'> {
  const beyond = (w: Record<string, unknown>, g: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(w).filter(
        ([k, v]) => stableKey(withoutKept(v)) !== stableKey(withoutKept(g[k])),
      ),
    );
  return {
    paragraph: beyond(wanted.paragraph, given.paragraph),
    text: beyond(wanted.text, given.text),
  };
}

/** An id free in `held`: the wanted one, else it with `-2`, `-3`… appended. */
export function freeId(wanted: string, held: (id: string) => boolean): string {
  if (!held(wanted)) return wanted;
  let n = 2;
  while (held(`${wanted}-${n}`)) n++;
  return `${wanted}-${n}`;
}

export type FormatCarrier = {
  /** The tab's style for the file's style id, added when the tab lacks one of its name; none when the file lacks it. */
  readonly styleId: (fileId: string) => string | undefined;
  /** The tab's list for the file's list id: the paired one, else the file's added. */
  readonly listId: (fileId: string) => string | undefined;
  /** Records that the file's list is the tab's, as a paragraph both hold says (the first pairing stands). */
  readonly pairList: (fileId: string, oursId: string) => void;
  /** A file paragraph's formatting attributes as the tab names them. */
  readonly paragraphAttributes: (
    attributes: Readonly<Record<string, unknown>>,
  ) => Record<string, unknown>;
  /** One paragraph formatting attribute's value as the tab names it; undefined when it carries as none. */
  readonly paragraphValue: (key: string, value: unknown) => unknown;
  /** A file run's attributes as the tab names them. */
  readonly runAttributes: (
    attributes: Readonly<Record<string, unknown>>,
  ) => Record<string, unknown>;
  /** The tab's styles by name, as they stand (added ones too). */
  readonly oursStyle: (name: string) => Style | undefined;
  /** The names of the styles added, in order. */
  readonly addedStyles: () => readonly string[];
  /** What the tab's ids mean as they stand: its styles (added and replaced ones too), lists and defaults. */
  readonly oursNames: () => SideNames;
  /** A style of the tab's written over, by its id. */
  readonly replaceStyle: (style: Style) => void;
};

export function formatCarrier(
  doc: Y.Doc,
  format: TextDocumentFormat,
  file: TextDocument,
): FormatCarrier {
  const ours = readLiveDocument(doc, format);
  const oursByName = new Map(ours.styles.map((s) => [s.name, s]));
  const oursById = new Map(ours.styles.map((s) => [s.id, s]));
  const roles = new Set(ours.styles.flatMap((s) => (s.role ? [s.role] : [])));
  const fileById = new Map(file.styles.map((s) => [s.id, s]));
  const fileNames = sideNamesOf(file);
  const oursLists = new Set(Object.keys(TextDocumentState.lists(doc)));
  const lists = new Map<string, string>();
  const carrying = new Set<string>();
  const added: string[] = [];

  const styleId = (fileId: string): string | undefined => {
    const style = fileById.get(fileId);
    if (!style) return undefined;
    const held = oursByName.get(style.name);
    if (held) return held.id;
    // A loop of parents is carried once: the parent that closes it is dropped.
    if (carrying.has(style.name)) return undefined;
    carrying.add(style.name);
    const parent = style.parent === undefined ? undefined : styleId(style.parent);
    const id = freeId(style.id, (x) => oursById.has(x));
    const nextName = style.next === undefined ? undefined : fileById.get(style.next)?.name;
    const next = nextName === style.name ? id : nextName && oursByName.get(nextName)?.id;
    const { kept: _, parent: __, next: ___, role, ...rest } = style;
    const carried: Style = {
      ...rest,
      id,
      ...(parent === undefined ? {} : { parent }),
      ...(next === undefined ? {} : { next }),
      ...(role === undefined || roles.has(role) ? {} : { role }),
      // It means in the tab what it means in the file, under the tab's parent and defaults.
      ...formattingBeyond(
        effectiveOf(fileNames, style.id),
        effectiveOf({ styles: oursById, lists: ours.lists, defaults: ours.defaults }, parent),
      ),
    };
    setLiveStyles(doc, format, [carried]);
    oursByName.set(carried.name, carried);
    oursById.set(id, carried);
    if (carried.role) roles.add(carried.role);
    added.push(carried.name);
    carrying.delete(style.name);
    return id;
  };

  const listId = (fileId: string): string | undefined => {
    const paired = lists.get(fileId);
    if (paired !== undefined) return paired;
    const definition = file.lists[fileId];
    if (!definition) return undefined;
    const id = freeId(fileId, (x) => oursLists.has(x));
    TextDocumentState.setList(doc, id, withoutOwnKept(definition) as ListDefinition);
    oursLists.add(id);
    lists.set(fileId, id);
    return id;
  };

  const paragraphValue = (key: string, value: unknown): unknown => {
    if (value === undefined || value === null) return undefined;
    if (key === 'style') return typeof value === 'string' ? styleId(value) : undefined;
    if (key === 'list') {
      const place = value as ListPlace;
      const id = listId(place.id);
      return id === undefined ? undefined : { ...place, id };
    }
    return withoutOwnKept(value);
  };

  return {
    styleId,
    listId,
    pairList: (fileId, oursId) => {
      if (!lists.has(fileId)) lists.set(fileId, oursId);
    },
    paragraphValue,
    paragraphAttributes: (attributes) => {
      const out: Record<string, unknown> = {};
      for (const key of PARAGRAPH_FORMATTING) {
        const value = paragraphValue(key, attributes[key]);
        if (value !== undefined) out[key] = value;
      }
      return out;
    },
    runAttributes: (attributes) => {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attributes)) {
        if (key === RUN_KEPT_MARK || (SUGGESTION_MARKS as readonly string[]).includes(key))
          continue;
        if (key === TEXT_STYLE_MARK) {
          const id = styleId(String((value as { id?: unknown } | null)?.id));
          if (id !== undefined) out[key] = { id };
        } else out[key] = value;
      }
      return out;
    },
    oursStyle: (name) => oursByName.get(name),
    addedStyles: () => added,
    oursNames: () => ({ styles: oursById, lists: ours.lists, defaults: ours.defaults }),
    replaceStyle: (style) => {
      setLiveStyles(doc, format, [style]);
      oursById.set(style.id, style);
      oursByName.set(style.name, style);
    },
  };
}
