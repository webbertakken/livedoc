// Format > Align & indent > Tab stops (docs/specs/034-text-documents/text-and-paragraphs.md "Tab stops"): what the
// dialog opens on, the list it stages (a stop set at a position replaces the one there, at most TAB_STOPS_MAX), a stop
// in words, and the list set on every paragraph the selection touches. The full-size equivalent of the ruler's markers.
import type { Command, EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type * as Y from 'yjs';
import type { TextDocumentFormat } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import {
  canonical,
  DEFAULT_TAB_INTERVAL_PT,
  TAB_STOPS_MAX,
  TabStops,
  TextDocumentState,
  type TabAlign,
  type TabLeader,
  type TabStop,
} from '@livedoc/text-documents';
import { unitOf, type IndentUnit } from './indent-units';
import type { TextFormatting } from './text-document-formatting';
import { paragraphPropsOf, setParagraphProps } from './text-document-paragraph-formatting';
import { selectedParagraphs } from './text-document-paragraphs';
import { startUndoStep, TEXT_DOCUMENT_PAGE_ORIGIN } from './text-document-undo';

/** What the dialog opens on: the stops at the selection's start, whether the others touched differ, the interval. */
export type TabStopsReading = {
  readonly stops: readonly TabStop[];
  readonly differ: boolean;
  /** The document's interval between its default stops, in points. */
  readonly interval: number;
};

export function tabStopsOf(
  state: EditorState,
  formatting: TextFormatting,
  interval: number,
): TabStopsReading {
  const lists = selectedParagraphs(state).map(
    ({ node }) => paragraphPropsOf(node, formatting).tabStops ?? [],
  );
  const stops = lists[0] ?? [];
  return {
    stops,
    differ: lists.some((list) => canonical(list) !== canonical(stops)),
    interval,
  };
}

// A stop this near another's position is at the same place, as the ruler counts it.
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** A stop set, or why it is not. */
export type TabStopSet =
  | { readonly ok: true; readonly stops: readonly TabStop[] }
  | { readonly ok: false; readonly message: string };

/** The list the dialog stages until Apply. */
export const TabStopList = {
  /** The stop added in position order, or put in place of the one at its position. */
  set: (stops: readonly TabStop[], stop: TabStop): TabStopSet => {
    const others = stops.filter((s) => !near(s.position, stop.position));
    if (others.length >= TAB_STOPS_MAX)
      return { ok: false, message: `A paragraph holds at most ${TAB_STOPS_MAX} tab stops.` };
    return { ok: true, stops: TabStops.normalise([...others, stop]).stops };
  },
  /** The list without the stop at `position`. */
  remove: (stops: readonly TabStop[], position: number): readonly TabStop[] =>
    stops.filter((s) => !near(s.position, position)),
  /** No stops at all. */
  clear: (): readonly TabStop[] => [],
} as const;

export const ALIGN_WORDS: Record<TabAlign, string> = {
  start: 'Left',
  center: 'Centre',
  end: 'Right',
  decimal: 'Decimal',
};

export const LEADER_WORDS: Record<TabLeader, string> = {
  dot: 'dots',
  hyphen: 'hyphens',
  underscore: 'underline',
  'middle-dot': 'middle dots',
};

/** A stop in words: "2.54 cm, Right, dots leader". */
export function tabStopWords(stop: TabStop, unit: IndentUnit): string {
  const leader = stop.leader ? `, ${LEADER_WORDS[stop.leader]} leader` : '';
  return `${unitOf(stop.position, unit)} ${unit}, ${ALIGN_WORDS[stop.align]}${leader}`;
}

/** The list set on every paragraph the selection touches; one equal to its style's is none of its own. */
export const setTabStops = (formatting: TextFormatting, stops: readonly TabStop[]): Command =>
  setParagraphProps(formatting, () => ({ tabStops: [...stops] }));

/** The document's interval between its default stops, in points: its own, else 0.5 in. */
export const tabIntervalOf = (doc: Y.Doc, format: TextDocumentFormat): number =>
  TextDocumentState.defaults(doc, format).paragraph.tabInterval ?? DEFAULT_TAB_INTERVAL_PT;

/**
 * Apply: the list set on every paragraph the selection touches and, where it changed, the document's interval, as one
 * undo step (the interval with the page's origin, which undo tracks).
 */
export function applyTabStops(
  view: EditorView,
  doc: Y.Doc,
  format: TextDocumentFormat,
  formatting: TextFormatting,
  { stops, interval }: { readonly stops: readonly TabStop[]; readonly interval: number },
): void {
  startUndoStep(view);
  setTabStops(formatting, stops)(view.state, view.dispatch);
  if (Math.abs(interval - tabIntervalOf(doc, format)) > 0.005)
    TextDocumentState.setTabInterval(doc, format, interval, TEXT_DOCUMENT_PAGE_ORIGIN);
  startUndoStep(view);
  debugLog('[text-document] tab stops', { stops: stops.length, interval });
}
