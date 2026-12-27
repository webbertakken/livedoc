// Suggestions in the live state (docs/specs/034-text-documents/review.md "How a suggestion is kept"): kept in the
// writing where they stand, as marks on text (`insertion`, `deletion`, `format_change`), as the same attributes on an
// object in a line or a whole block, and on a paragraph as its break (`insertion`), its join (`deletion`) or its
// paragraph format (`formatChange`). A suggestion is every part with one id. Read, accepted and rejected here; the
// room's judge reads the writing with one person's suggestions rejected (`rejectOwn`).
import * as Y from 'yjs';
import { isDateTime } from '@livedoc/document';
import {
  CELL_MERGE,
  CELL_SPLIT,
  DELETION_MARK,
  FORMAT_CHANGE_MARK,
  INSERTION_MARK,
  PARAGRAPH,
  PARAGRAPH_FORMAT_CHANGE,
  PICTURE,
  SUGGESTION_MARKS,
  TABLE,
  TABLE_CELL,
  TABLE_HEADER,
  TABLE_ROW,
} from './live-names';
import {
  cellMergeOf,
  cellsOf,
  coveredFromAbove,
  isSplitNewCell,
  mergeRejectPlan,
  settleCellReshapes,
  type CellRejectNotice,
} from './live-cell-reshapes';
import { liveWritings } from './live-stories';
import { fitTableWidth } from './live-table-fit';
import { shrinkCrossingSpans } from './live-table-spans';
import {
  deltaOf,
  elementsOf,
  emptiedContainer,
  isEmpty,
  isSuggestionMark,
  type FormatChangeMark,
  type ParagraphFormatChangeMark,
  type SuggestionMark,
} from './live-suggestion-marks';
import { ownBy, ownMarksWellFormed, readingOf } from './live-suggestions-own';
import { isObject } from './live-values';

export {
  DELETION_MARK,
  FORMAT_CHANGE_MARK,
  INSERTION_MARK,
  PARAGRAPH_FORMAT_CHANGE,
  SUGGESTION_MARKS,
};
export {
  isSuggestionMark,
  isWellFormedMark,
  SUGGESTION_AUTHOR_NAME_MAX,
  SUGGESTION_ID_MAX,
  TEXT_DOCUMENT_SUGGESTIONS_MAX,
  type FormatChangeMark,
  type ParagraphFormatChangeMark,
  type SuggestionMark,
} from './live-suggestion-marks';

export type SuggestionPartKind =
  | 'insertion'
  | 'deletion'
  | 'format'
  | 'break'
  | 'join'
  | 'paragraph-format'
  | 'block-insertion'
  | 'block-deletion'
  | 'cell-merge'
  | 'cell-split';

/** What a picture that shows a drawing reads as in a suggestion's part (review.md "Drawings"). */
export const DRAWING_ELEMENT = 'drawing';

/** An object's or a block's name in a suggestion's part: its element's, a drawing's picture a drawing. */
function elementOf(node: Y.XmlElement): string {
  const drawing = node.nodeName === PICTURE ? node.getAttribute('drawing') : undefined;
  return typeof drawing === 'string' && drawing ? DRAWING_ELEMENT : node.nodeName;
}

/** One stretch or element of a suggestion: its kind, its text (an object's or a block's: its element's name). */
export type SuggestionPart = {
  readonly kind: SuggestionPartKind;
  readonly text: string;
  /** A format part: the text formatting attributes it changed, as its marks' `before` name them. */
  readonly changed?: readonly string[];
  /** An object's or a block's part: its element's name, `drawing` for a picture that shows a drawing. */
  readonly element?: string;
  /** A break part: the break its paragraph starts with, where it is more than a paragraph break. */
  readonly breakKind?: SuggestedBreakKind;
};

/** What a suggested paragraph break puts in, beyond a paragraph: a page break, a column break, a horizontal line. */
export type SuggestedBreakKind = 'page' | 'column' | 'horizontal-line';

/**
 * The break a paragraph carrying a suggested break starts with, by its own formatting: a page or a column break before
 * it, else a horizontal line where it is empty with a bottom border (review.md "Breaks and lines"); none otherwise.
 */
export function suggestedBreakKind(props: unknown, empty: boolean): SuggestedBreakKind | undefined {
  if (!isObject(props)) return undefined;
  if (props.pageBreakBefore === true) return 'page';
  if (props.columnBreakBefore === true) return 'column';
  const borders = props.borders;
  if (empty && isObject(borders) && isObject(borders.bottom)) return 'horizontal-line';
  return undefined;
}

type ReadPart = {
  kind: SuggestionPartKind;
  text: string;
  changed?: string[];
  element?: string;
  breakKind?: SuggestedBreakKind;
};

export type TextDocumentSuggestion = SuggestionMark & {
  /** The document tab its first part is in, or the tab that shows the story it is in. */
  readonly tab: string;
  /** The story (a header's, footer's or note's fragment id) its first part is in; none in a tab's body. */
  readonly story?: string;
  readonly parts: readonly SuggestionPart[];
};

/** The text formatting attributes a format mark's `before` names. */
const changedOf = (value: unknown): string[] => {
  const before = isObject(value) ? value.before : undefined;
  return isObject(before) ? Object.keys(before) : [];
};

const marksOf = (value: unknown, ids: ReadonlySet<string>): boolean =>
  isSuggestionMark(value) && ids.has(value.id);

const TEXT_KINDS: readonly [string, SuggestionPartKind][] = [
  [INSERTION_MARK, 'insertion'],
  [DELETION_MARK, 'deletion'],
  [FORMAT_CHANGE_MARK, 'format'],
];

/**
 * The document's suggestions, in the tabs' order and the writing's, each tab's body before the stories it shows, each
 * with its parts.
 */
function read(doc: Y.Doc): TextDocumentSuggestion[] {
  const found = new Map<
    string,
    { mark: SuggestionMark; tab: string; story?: string; parts: ReadPart[] }
  >();
  let last: ReadPart | null = null;
  // The writing being walked.
  let where: { tab: string; story?: string } = { tab: '' };
  const add = (
    value: unknown,
    kind: SuggestionPartKind,
    text: string,
    element?: string,
    breakKind?: SuggestedBreakKind,
  ) => {
    if (!isSuggestionMark(value)) return;
    let entry = found.get(value.id);
    if (!entry) {
      entry = { mark: value, ...where, parts: [] };
      found.set(value.id, entry);
    }
    const previous = entry.parts.at(-1);
    if (
      previous &&
      previous === last &&
      previous.kind === kind &&
      kind !== 'break' &&
      kind !== 'join' &&
      element === undefined &&
      previous.element === undefined
    ) {
      previous.text += text;
      if (previous.changed)
        previous.changed = [...new Set([...previous.changed, ...changedOf(value)])].sort();
      return;
    }
    last = {
      kind,
      text,
      ...(kind === 'format' ? { changed: changedOf(value).sort() } : {}),
      ...(element !== undefined ? { element } : {}),
      ...(breakKind !== undefined ? { breakKind } : {}),
    };
    entry.parts.push(last);
  };
  const walk = (parent: Y.XmlFragment | Y.XmlElement, inParagraph: boolean): void => {
    for (const node of elementsOf(parent)) {
      if (node instanceof Y.XmlText) {
        for (const op of deltaOf(node)) {
          const text = typeof op.insert === 'string' ? op.insert : '';
          const marks = TEXT_KINDS.filter(([name]) => isSuggestionMark(op.attributes?.[name]));
          if (marks.length === 0) last = null;
          for (const [name, kind] of marks) add(op.attributes![name], kind, text);
        }
        continue;
      }
      const name = node.nodeName;
      if (name === PARAGRAPH) {
        const kind = suggestedBreakKind(node.getAttribute('props'), isEmpty(node));
        add(node.getAttribute(INSERTION_MARK), 'break', '', undefined, kind);
        add(node.getAttribute(DELETION_MARK), 'join', '');
        add(node.getAttribute(PARAGRAPH_FORMAT_CHANGE), 'paragraph-format', '');
        last = null;
        walk(node, true);
        last = null;
        continue;
      }
      const element = elementOf(node);
      if (name === TABLE_CELL || name === TABLE_HEADER) {
        add(node.getAttribute(CELL_MERGE), 'cell-merge', name, element);
        add(node.getAttribute(CELL_SPLIT), 'cell-split', name, element);
      }
      // A split's new cells are the split's part, not a part of their own.
      if (!inParagraph && isSplitNewCell(node)) {
        last = null;
        walk(node, false);
        continue;
      }
      add(
        node.getAttribute(INSERTION_MARK),
        inParagraph ? 'insertion' : 'block-insertion',
        name,
        element,
      );
      add(
        node.getAttribute(DELETION_MARK),
        inParagraph ? 'deletion' : 'block-deletion',
        name,
        element,
      );
      if (!inParagraph) {
        last = null;
        walk(node, false);
      }
    }
  };
  for (const { tab, story, fragment } of liveWritings(doc)) {
    last = null;
    where = story === undefined ? { tab } : { tab, story };
    walk(fragment, false);
  }
  return [...found.entries()].map(([id, { mark, tab, story, parts }]) => ({
    id,
    at: isDateTime(mark.at) ? mark.at : 0,
    author: mark.author,
    tab,
    ...(story === undefined ? {} : { story }),
    parts,
  }));
}

/** The distinct suggestions the bodies hold. */
const count = (doc: Y.Doc): number => read(doc).length;

/** Every suggestion's mark the writings hold, wherever it stands: on text, an object, a paragraph, a block or a cell. */
function marks(doc: Y.Doc): SuggestionMark[] {
  const visit = (parent: Y.XmlFragment | Y.XmlElement): unknown[] =>
    elementsOf(parent).flatMap((node) =>
      node instanceof Y.XmlText
        ? deltaOf(node).flatMap((op) => SUGGESTION_MARKS.map((name) => op.attributes?.[name]))
        : [
            ...[INSERTION_MARK, DELETION_MARK, PARAGRAPH_FORMAT_CHANGE, CELL_MERGE, CELL_SPLIT].map(
              (name) => node.getAttribute(name) as unknown,
            ),
            ...visit(node),
          ],
    );
  return liveWritings(doc)
    .flatMap(({ fragment }) => visit(fragment))
    .filter(isSuggestionMark);
}

/** Appends a paragraph's content to the paragraph at `into` before it, its first text into the other's last. */
function joinInto(parent: Y.XmlFragment | Y.XmlElement, index: number, into: number): void {
  const paragraph = parent.get(index) as Y.XmlElement;
  const previous = parent.get(into) as Y.XmlElement;
  for (const child of elementsOf(paragraph)) {
    const tail = previous.length > 0 ? previous.get(previous.length - 1) : null;
    if (child instanceof Y.XmlText && tail instanceof Y.XmlText) {
      tail.applyDelta([{ retain: tail.length }, ...(deltaOf(child) as { insert: string }[])]);
    } else {
      previous.push([child.clone()]);
    }
  }
  parent.delete(index, 1);
}

/** Which marks are settled: a suggestion's by its id, or every one of a person's. */
type Settled = (value: unknown) => boolean;

/** Settles some suggestions' marks on a text: deletes what goes, formats what stays. */
function settleText(text: Y.XmlText, settled: Settled, accept: boolean): void {
  const steps: {
    at: number;
    length: number;
    drop: boolean;
    attributes: Record<string, unknown>;
  }[] = [];
  let at = 0;
  for (const op of deltaOf(text)) {
    const length = typeof op.insert === 'string' ? op.insert.length : 1;
    const attrs = op.attributes ?? {};
    const inserted = settled(attrs[INSERTION_MARK]);
    const deleted = settled(attrs[DELETION_MARK]);
    const formatted = settled(attrs[FORMAT_CHANGE_MARK]);
    if (inserted || deleted || formatted) {
      const drop = (inserted && !accept) || (deleted && accept);
      const attributes: Record<string, unknown> = {};
      if (inserted) attributes[INSERTION_MARK] = null;
      if (deleted) attributes[DELETION_MARK] = null;
      if (formatted) {
        attributes[FORMAT_CHANGE_MARK] = null;
        if (!accept)
          Object.assign(attributes, (attrs[FORMAT_CHANGE_MARK] as FormatChangeMark).before ?? {});
      }
      steps.push({ at, length, drop, attributes });
    }
    at += length;
  }
  for (const step of steps.reverse()) {
    if (step.drop) text.delete(step.at, step.length);
    else text.format(step.at, step.length, step.attributes);
  }
}

/** Puts a paragraph's style, formatting and list back as its paragraph format suggestion had them. */
function restoreParagraph(
  paragraph: Y.XmlElement,
  before: ParagraphFormatChangeMark['before'],
): void {
  for (const name of ['style', 'props', 'list'] as const) {
    const value = before[name];
    if (value === null || value === undefined) paragraph.removeAttribute(name);
    else paragraph.setAttribute(name, value as string);
  }
}

/** Whether settling takes a block away: its insertion rejected or its deletion accepted. */
const takenAway = (node: unknown, settled: Settled, accept: boolean): boolean =>
  node instanceof Y.XmlElement &&
  node.nodeName !== PARAGRAPH &&
  settled(node.getAttribute(accept ? DELETION_MARK : INSERTION_MARK));

/** Settles some suggestions within a parent's children, from the last backwards so indexes hold. */
function settleChildren(
  parent: Y.XmlFragment | Y.XmlElement,
  settled: Settled,
  accept: boolean,
  inParagraph: boolean,
  // The tables a column of this suggestion was accepted into.
  widened: Set<Y.XmlElement> = new Set(),
  // The cells a split put in: never a column's, so they neither shrink a merged cell nor widen their table.
  splitNew: Set<Y.XmlElement> = new Set(),
): void {
  for (let index = parent.length - 1; index >= 0; index--) {
    const node = parent.get(index);
    if (node instanceof Y.XmlText) {
      settleText(node, settled, accept);
      continue;
    }
    if (!(node instanceof Y.XmlElement)) continue;
    if (node.nodeName === PARAGRAPH && !inParagraph) {
      settleChildren(node, settled, accept, true, widened, splitNew);
      const format = node.getAttribute(PARAGRAPH_FORMAT_CHANGE) as unknown;
      if (settled(format)) {
        if (!accept) restoreParagraph(node, (format as ParagraphFormatChangeMark).before ?? {});
        node.removeAttribute(PARAGRAPH_FORMAT_CHANGE);
      }
      const joins =
        (settled(node.getAttribute(INSERTION_MARK)) && !accept) ||
        (settled(node.getAttribute(DELETION_MARK)) && accept);
      if (settled(node.getAttribute(INSERTION_MARK))) node.removeAttribute(INSERTION_MARK);
      if (settled(node.getAttribute(DELETION_MARK))) node.removeAttribute(DELETION_MARK);
      // The paragraph it joins: the one before, past any block this settling takes away.
      let before = index - 1;
      while (before >= 0 && takenAway(parent.get(before), settled, accept)) before--;
      const previous = before >= 0 ? parent.get(before) : null;
      if (joins && previous instanceof Y.XmlElement && previous.nodeName === PARAGRAPH)
        joinInto(parent, index, before);
      // A rejected break with no paragraph before it (first, or after a block), or an accepted join after a block: its
      // paragraph goes when nothing of it is left and something follows it.
      else if (joins && (before >= 0 || !accept) && index < parent.length - 1 && isEmpty(node))
        parent.delete(index, 1);
      continue;
    }
    if (node.nodeName === TABLE) {
      for (const cell of cellsOf(node)) if (isSplitNewCell(cell)) splitNew.add(cell);
      // Merges and splits first, so the rows settle on the table they leave.
      settleCellReshapes(node, settled, accept, PARAGRAPH);
      // A merged cell crossing a row or column this settling takes away shrinks next, read on the whole grid.
      shrinkCrossingSpans(node, (part) => takenAway(part, settled, accept) && !splitNew.has(part));
    }
    if (!inParagraph) settleChildren(node, settled, accept, false, widened, splitNew);
    const inserted = settled(node.getAttribute(INSERTION_MARK));
    const deleted = settled(node.getAttribute(DELETION_MARK));
    if (
      inserted &&
      accept &&
      (node.nodeName === TABLE_CELL || node.nodeName === TABLE_HEADER) &&
      !splitNew.has(node)
    ) {
      const table = parent.parent;
      if (table instanceof Y.XmlElement) widened.add(table as Y.XmlElement);
    }
    if (
      (inserted && !accept) ||
      (deleted && accept) ||
      (emptiedContainer(node.nodeName, node.length) && !heldOpen(node))
    ) {
      parent.delete(index, 1);
      continue;
    }
    if (inserted) node.removeAttribute(INSERTION_MARK);
    if (deleted) node.removeAttribute(DELETION_MARK);
  }
}

/** A row emptied by settling that a cell above still spans into stays: the table's places are in it. */
const heldOpen = (node: Y.XmlElement): boolean =>
  node.nodeName === TABLE_ROW && coveredFromAbove(node);

/** How wide the text is where a settled table stands, in points: a table a column made wider is fitted to it. */
export type SuggestionFit = { readonly width: number };

/** Settles the suggestions `ids` in one transaction; how many there were. */
function settleIds(
  doc: Y.Doc,
  ids: ReadonlySet<string>,
  accept: boolean,
  origin: unknown,
  fit?: SuggestionFit,
): number {
  if (ids.size === 0) return 0;
  doc.transact(() => {
    const widened = new Set<Y.XmlElement>();
    for (const { fragment } of liveWritings(doc))
      settleChildren(fragment, (value) => marksOf(value, ids), accept, false, widened);
    if (fit) for (const table of widened) if (table.parent) fitTableWidth(table, fit.width);
  }, origin);
  return ids.size;
}

function settle(
  doc: Y.Doc,
  id: string,
  accept: boolean,
  origin: unknown,
  fit?: SuggestionFit,
): boolean {
  if (!read(doc).some((s) => s.id === id)) return false;
  return settleIds(doc, new Set([id]), accept, origin, fit) > 0;
}

/**
 * Settles every suggestion of the document, or only those of the author whose key is `only`, in one transaction
 * (review.md "Reviewing suggestions"); how many.
 */
function settleAll(
  doc: Y.Doc,
  accept: boolean,
  origin: unknown,
  { only, fit }: { only?: string; fit?: SuggestionFit } = {},
): number {
  const ids = new Set(
    read(doc)
      .filter((s) => only === undefined || s.author.key === only)
      .map((s) => s.id),
  );
  return settleIds(doc, ids, accept, origin, fit);
}

/** Rejects every suggestion of the person whose key is `key` in one body, header, footer or note, as Reject does. */
function rejectOwn(fragment: Y.XmlFragment, key: string): void {
  fragment.doc?.transact(() =>
    settleChildren(fragment, (value) => ownBy(value, key), false, false),
  );
}

/** The fragment as it reads with `key`'s suggestions rejected, the document untouched. */
function ownRejected(fragment: Y.XmlFragment, key: string): string {
  const copy = new Y.Doc();
  if (fragment.doc) Y.applyUpdate(copy, Y.encodeStateAsUpdate(fragment.doc));
  const own = copy.getXmlFragment(Y.findRootTypeKey(fragment));
  rejectOwn(own, key);
  return readingOf(own);
}

/** A copy of the document with every suggestion accepted or rejected, the document untouched: a preview's. */
function settledCopy(doc: Y.Doc, accept: boolean): Y.Doc {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  settleAll(copy, accept, null);
  return copy;
}

/**
 * What rejecting the suggestions `ids` (every one when none) would say of their merges, read before rejecting: a merge
 * whose cell changed its number of blocks, a merge whose table changed around it (review.md "Merging and splitting
 * cells"). Reads only.
 */
function rejectNotices(doc: Y.Doc, ids?: ReadonlySet<string>): CellRejectNotice[] {
  const notices: CellRejectNotice[] = [];
  const visit = (parent: Y.XmlFragment | Y.XmlElement): void => {
    for (const node of elementsOf(parent)) {
      if (!(node instanceof Y.XmlElement)) continue;
      if (node.nodeName === TABLE)
        for (const cell of cellsOf(node)) {
          const merge = cellMergeOf(cell);
          if (!merge || (ids && !ids.has(merge.id))) continue;
          const { notice } = mergeRejectPlan(node, cell, merge);
          if (notice) notices.push(notice);
        }
      if (node.nodeName !== PARAGRAPH) visit(node);
    }
  };
  for (const { fragment } of liveWritings(doc)) visit(fragment);
  return notices;
}

export const LiveSuggestions = {
  read,
  marks,
  count,
  /** Whether a value is a well-read suggestion mark whose author holds `key`. */
  isOwnMark: ownBy,
  /**
   * Accepts a suggestion in one transaction; false when the document holds no part of it. With `fit`, a table a
   * column of it was accepted into that now runs past the text's width is fitted to it (review.md "Rows and columns").
   */
  accept: (doc: Y.Doc, id: string, origin: unknown, fit?: SuggestionFit): boolean =>
    settle(doc, id, true, origin, fit),
  /** Rejects a suggestion in one transaction; false when the document holds no part of it. */
  reject: (doc: Y.Doc, id: string, origin: unknown): boolean => settle(doc, id, false, origin),
  /** Accepts or rejects every suggestion (or only `only`'s) as one change; how many (review.md "Reviewing suggestions"). */
  settleAll,
  settledCopy,
  rejectNotices,
  rejectOwn,
  ownRejected,
  /** The fragment as it reads, printed so equal readings print equal. */
  reading: readingOf,
  ownMarksWellFormed,
} as const;
