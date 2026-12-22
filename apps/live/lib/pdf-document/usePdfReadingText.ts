'use client';

// The text of a PDF's pages as a person reads it (docs/specs/035-pdf-documents/reading-surface.md "The pages":
// Selecting text, Copy, Previous view, The context menu; "Find"): the selection, Copy and Select all, Find, the
// page's context menu, and the keys that reach them outside a field. Composed by the surface, which hands it the view.
import { useCallback, useMemo, type KeyboardEvent } from 'react';
import type { CaretWay, LinkTarget, PageInfo, PageTurns, PdfEngine } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { FIND } from './pdf-menus';
import { usePdfContextMenu } from './usePdfContextMenu';
import type { PdfReplaceSource } from './pdf-replace';
import { usePdfFind } from './usePdfFind';
import { usePdfTextActions } from './usePdfTextActions';
import { usePdfTextSelection, type PdfCaretMove } from './usePdfTextSelection';
import type { PdfSpot } from './usePdfView';

// The arrows that move the text caret: by character across, by line up and down.
const CARET_KEYS: Record<string, readonly [PdfCaretMove, CaretWay]> = {
  ArrowLeft: ['character', -1],
  ArrowRight: ['character', 1],
  ArrowUp: ['line', -1],
  ArrowDown: ['line', 1],
};

type Engine = Pick<PdfEngine, 'pageText' | 'pageTags' | 'fileMarks' | 'outline' | 'pageMatrix'>;

export function usePdfReadingText({
  engine,
  pages,
  page,
  turns,
  pagesElement,
  mayCopy,
  jump,
  follow,
  step,
  onProblem,
  boxes = null,
}: {
  engine: Engine | null;
  // The pages read; null before the PDF is open.
  pages: readonly PageInfo[] | null;
  // The page in view: Select all's.
  page: number;
  turns: PageTurns;
  pagesElement: HTMLElement | null;
  // Whether the file's permissions allow copying.
  mayCopy: boolean;
  jump: (index: number, at?: PdfSpot) => void;
  follow: (target: LinkTarget | null) => void;
  // Previous view and Next view; false with nowhere to go.
  step: (way: 'back' | 'forward') => boolean;
  onProblem: (problem: string) => void;
  // The text boxes' words, where this person may replace them (editing-text.md "Find and replace").
  boxes?: PdfReplaceSource | null;
}) {
  const selection = usePdfTextSelection(engine, pages);
  const text = usePdfTextActions({
    selected: selection.selected,
    selectAll: selection.selectAll,
    page,
    mayCopy,
    onProblem,
  });
  const find = usePdfFind({ engine, pages: pages ?? [], turns, jump, follow, boxes });
  const { ask, actions: findActions } = find;
  const findSelection = useCallback(
    (query: string) => {
      findActions[FIND]?.run();
      ask(query);
    },
    [findActions, ask],
  );
  const contextMenu = usePdfContextMenu({
    pages: pagesElement,
    selected: selection.selected,
    onFind: findSelection,
  });
  const actions = useMemo<OfficeActions>(
    () => ({ ...text.actions, ...find.actions, ...contextMenu.actions }),
    [text.actions, find.actions, contextMenu.actions],
  );

  /**
   * The text caret's keys on the pages (accessibility.md "Keyboard alone"): Enter or F7 with Select in hand places it,
   * the arrows move it by character and line, ⌥ by word, ⇧ extending the selection; Escape removes it.
   */
  const caretKey = (event: KeyboardEvent<HTMLElement>, caretTool: boolean): boolean => {
    if (event.ctrlKey || event.metaKey) return false;
    const bare = !event.altKey && !event.shiftKey;
    if (caretTool && bare && (event.key === 'Enter' || event.key === 'F7')) {
      event.preventDefault();
      selection.placeCaret(page);
      return true;
    }
    if (event.key === 'Escape' && bare) return selection.dropCaret();
    const move = CARET_KEYS[event.key];
    if (!move || !selection.caret) return false;
    const [unit, way] = move;
    const by = unit === 'character' && event.altKey ? 'word' : unit;
    if (!selection.moveCaret(by, way, event.shiftKey)) return false;
    event.preventDefault();
    return true;
  };

  /**
   * The keys it hears outside a field: the text caret's on the pages, ⌘A on the pages, ⌘C, ⌥← and ⌥→, Escape; true
   * where one was taken. `caretTool`: whether Select is in hand, so Enter or F7 places the caret.
   */
  const onKey = (event: KeyboardEvent<HTMLElement>, caretTool = false): boolean => {
    if (pages && event.target === pagesElement && caretKey(event, caretTool)) return true;
    const key = event.key.toLowerCase();
    const command = (event.ctrlKey || event.metaKey) && !event.altKey;
    // ⌘A on the pages selects the page in view's text; elsewhere it is the browser's.
    if (pages && command && key === 'a' && event.target === pagesElement) {
      event.preventDefault();
      selection.selectAll(page);
      return true;
    }
    // ⌘C copies the text selected on the pages; with none selected it is the browser's.
    if (command && !event.shiftKey && key === 'c' && text.copyKey()) {
      event.preventDefault();
      return true;
    }
    // ⌥← and ⌥→: Previous view and Next view; with nowhere to go the keys stay the browser's.
    const alone = !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (event.altKey && alone && (key === 'arrowleft' || key === 'arrowright')) {
      if (step(key === 'arrowleft' ? 'back' : 'forward')) event.preventDefault();
      return true;
    }
    // Escape clears the selection, and goes on to the tools.
    if (key === 'escape' && !event.altKey && selection.selected) selection.clear();
    return false;
  };

  return { selection, find, contextMenu: contextMenu.source, actions, onKey };
}
