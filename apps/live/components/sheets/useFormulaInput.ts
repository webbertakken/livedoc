'use client';

// The keys of a cell being edited, in place or in the formula bar (docs/specs/029-sheets/sheet.md "Editing",
// "Writing formulas"; grid-and-editing.md "Formulas"): Enter, Tab and their Shift forms save and move, Alt+Enter
// (Ctrl+Enter on a Mac) breaks the line, Ctrl/⌘+Enter fills the selection, Escape throws the edit away, F4 cycles a
// reference's $ parts, Ctrl+Shift+Enter wraps the formula in ARRAYFORMULA, and the function list takes the arrows,
// Tab and Enter while it is open. Typing over a cell, an arrow key ends the edit and moves (or, at a place a reference
// can go in a formula, points at a cell).
import { readWorkbook } from '@/components/sheets/read-workbook';
import { useCallback, useMemo, useState } from 'react';
import {
  formatA1,
  formatRange,
  moveSelection,
  normaliseRange,
  single,
  type Dir,
} from '@livedoc/sheets';
import { debugLog } from '@/lib/debug-log';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import {
  acceptFunction,
  cycleAbsolute,
  functionMatches,
  insertReference,
  referenceSlot,
  wrapInArrayFormula,
} from './formula-assist';
import { formulaKey } from './formula-keys';
import { useSheetController } from './sheet-controller';
import { dropdownMatches, isDropdownCell, type DropdownMatch } from './rules/dropdown-assist';
import { columnTexts, completionOf } from './column-autocomplete';
import { useSheetSuggestionControls } from '@/lib/spreadsheet/sheet-suggestion-controls';
import { toggleFunctionHelp, toggleFunctionHelpSize } from './function-help-pref';
import { formulaPreviewHidden, toggleFormulaPreview } from './formula-preview-pref';
import { inputTextAt, type SheetActions } from './useSheetActions';

const ARROWS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export type FormulaInput = {
  error: { message: string; at: number } | null;
  pick: number;
  setPick: (i: number) => void;
  matches: ReturnType<typeof functionMatches>;
  // A dropdown cell's options matching what is typed (data-validation.md "Using a dropdown"), or null.
  options: DropdownMatch[] | null;
  // The column's one text completing what is typed (settings.md "Suggestion controls"), or null.
  completion: string | null;
  pickOption: (value: string) => void;
  caret: number;
  setCaret: (n: number) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  accept: (name: string, el: HTMLTextAreaElement | null) => void;
  // Save the open edit where it is; false (with the error shown) when it cannot be saved.
  save: () => boolean;
  // Put text into the open edit at its caret, or open the active cell's edit with the text after its own (Insert ›
  // Emoji, inserted-objects.md, D635).
  insertText: (text: string) => void;
};

export function useFormulaInput(actions: SheetActions): FormulaInput {
  const c = useSheetController();
  const [error, setError] = useState<{ message: string; at: number } | null>(null);
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  // Where the arrow keys are pointing while a formula is typed over a cell (point mode), with the slot it fills.
  const [point, setPoint] = useState<{
    r: number;
    c: number;
    slot: { start: number; end: number };
  } | null>(null);
  const editing = c.editing;
  const draft = editing?.draft ?? '';
  // Range selection (grid-and-editing.md "Formulas", D814): on in an edit begun by typing, off in any other, and
  // switched by F2 or Ctrl+E for the rest of the edit it was switched in.
  const editId = editing ? `${c.sheet.id}:${editing.r}:${editing.c}:${editing.origin}` : null;
  const [switched, setSwitched] = useState<{ edit: string; on: boolean } | null>(null);
  const pointing =
    switched && switched.edit === editId ? switched.on : editing?.origin === 'type';
  const rangeNames = (c.sheet.layout.names ?? []).map((x) => x.name);
  const controls = useSheetSuggestionControls();
  // Enable Named Function Suggestions: off, the list offers none (typed in full, one still works).
  const namedFunctions = controls.namedFunctionSuggestions
    ? readWorkbook(c.version, () => c.workbook.functionList()).map((f) => f.name)
    : [];
  const matches = editing ? functionMatches(draft, caret, 8, rangeNames, namedFunctions) : null;
  // Escape closes the options and keeps the typing, until the next change.
  const [optionsClosed, setOptionsClosed] = useState(false);
  const options =
    editing && !optionsClosed && !matches
      ? readWorkbook(c.version, () =>
          dropdownMatches(c.workbook, c.sheet.id, { r: editing.r, c: editing.c }, draft),
        )
      : null;

  // Enable Autocomplete: the column is read once, as the edit starts in place; never in the formula bar, whose
  // text cannot show the offer, nor in a dropdown's cell, which offers its options.
  const editKey =
    editing && editing.origin !== 'bar' ? `${c.sheet.id}:${editing.r}:${editing.c}` : null;
  const texts = useMemo(
    () =>
      editKey === null || !editing || isDropdownCell(c.workbook, c.sheet.id, editing)
        ? []
        : columnTexts(c.sheet, editing.r, editing.c),
    [editKey], // oxlint-disable-line react/exhaustive-deps
  );
  // Delete or Backspace drops the offer until the next change.
  const [completionDropped, setCompletionDropped] = useState(false);
  const completion =
    controls.autocomplete && !completionDropped && !matches && !options && caret === draft.length
      ? completionOf(texts, draft)
      : null;

  const setDraft = useCallback(
    (next: string, nextCaret: number, el?: HTMLTextAreaElement | null) => {
      if (!c.editing) return;
      c.setEditing({ ...c.editing, draft: next });
      setCaret(nextCaret);
      setError(null);
      if (el) requestAnimationFrame(() => el.setSelectionRange(nextCaret, nextCaret));
    },
    [c],
  );

  const commit = (move: Dir | 'none', all = false, override?: string): boolean => {
    const r = actions.commitEdit(move, all, override);
    if (!r.ok) setError({ message: r.message, at: r.at });
    else {
      setPoint(null);
      setError(null);
    }
    return r.ok;
  };

  const accept = (name: string, el: HTMLTextAreaElement | null) => {
    if (!matches) return;
    const next = acceptFunction(draft, matches, caret, name);
    setDraft(next.draft, next.caret, el);
    setPick(0);
  };

  // A picked option is the cell's value: saved as the edit, then the active cell moves down.
  const pickOption = (value: string, move: Dir | 'none' = 'down') => {
    if (!c.editing) return;
    commit(move, false, value);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (!editing) return;
    const own = formulaKey(e, currentOfficePlatform().platform);
    // Shift+F1 hides the function help card while a formula is typed, and shows it again; F1 makes it compact and
    // full again (surface.md "Formula bar", D131, D813).
    if ((own === 'helpShown' || own === 'helpSize') && draft.startsWith('=')) {
      e.preventDefault();
      if (own === 'helpShown') toggleFunctionHelp();
      else toggleFunctionHelpSize();
      debugLog('[sheet] function help', { key: own, r: editing.r, c: editing.c });
      return;
    }
    // F9 hides the result preview while a formula is typed, and shows it again (grid-and-editing.md D816).
    if (own === 'previews' && draft.startsWith('=')) {
      e.preventDefault();
      toggleFormulaPreview();
      debugLog('[sheet] result preview', { hidden: formulaPreviewHidden() });
      return;
    }
    if (own === 'rangeSelection' && draft.startsWith('=') && editId) {
      e.preventDefault();
      setSwitched({ edit: editId, on: !pointing });
      setPoint(null);
      debugLog('[sheet] range selection', { on: !pointing, r: editing.r, c: editing.c });
      return;
    }
    const el = e.currentTarget;
    const at = el.selectionStart ?? draft.length;
    if (options && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPick((p) => (p + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
      return;
    }
    if (
      options &&
      (e.key === 'Tab' || (e.key === 'Enter' && !e.altKey && !e.metaKey && !e.ctrlKey))
    ) {
      e.preventDefault();
      pickOption(
        options[Math.min(pick, options.length - 1)]!.value,
        e.key === 'Tab' ? (e.shiftKey ? 'left' : 'right') : e.shiftKey ? 'up' : 'down',
      );
      return;
    }
    if (options && e.key === 'Escape') {
      e.preventDefault();
      setOptionsClosed(true);
      return;
    }
    if (completion && (e.key === 'Backspace' || e.key === 'Delete')) {
      e.preventDefault();
      setCompletionDropped(true);
      return;
    }
    if (
      completion &&
      (e.key === 'Tab' || e.key === 'Enter') &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey
    ) {
      e.preventDefault();
      debugLog('[sheet] autocomplete taken', { r: editing.r, c: editing.c });
      commit(
        e.key === 'Tab' ? (e.shiftKey ? 'left' : 'right') : e.shiftKey ? 'up' : 'down',
        false,
        completion,
      );
      return;
    }
    if (matches && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPick(
        (p) => (p + (e.key === 'ArrowDown' ? 1 : matches.names.length - 1)) % matches.names.length,
      );
      return;
    }
    if (
      matches &&
      (e.key === 'Tab' ||
        (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey))
    ) {
      e.preventDefault();
      accept(matches.names[Math.min(pick, matches.names.length - 1)]!, el);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setPoint(null);
      setError(null);
      actions.cancelEdit();
      return;
    }
    if (own === 'lineBreak') {
      e.preventDefault();
      setDraft(`${draft.slice(0, at)}\n${draft.slice(el.selectionEnd ?? at)}`, at + 1, el);
      return;
    }
    const wrapped = own === 'arrayEntry' ? wrapInArrayFormula(draft) : null;
    if (wrapped) {
      e.preventDefault();
      debugLog('[sheet] array entry', { r: editing.r, c: editing.c });
      setDraft(wrapped.draft, wrapped.caret, el);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(e.ctrlKey || e.metaKey ? 'none' : e.shiftKey ? 'up' : 'down', e.ctrlKey || e.metaKey);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      commit(e.shiftKey ? 'left' : 'right');
      return;
    }
    if (own === 'anchors') {
      e.preventDefault();
      const next = cycleAbsolute(draft, at);
      if (next) setDraft(next.draft, next.caret, el);
      return;
    }
    const dir = ARROWS[e.key];
    if (dir && draft.startsWith('=') && pointing) {
      const slot = point?.slot ?? referenceSlot(draft, at);
      if (slot) {
        // Point mode: the arrows move a reference through the grid (Shift grows it into a range).
        e.preventDefault();
        const from = point ?? { r: editing.r, c: editing.c };
        const moved = moveSelection(single({ r: from.r, c: from.c }), dir, c.grid).active;
        const text =
          e.shiftKey && point
            ? formatRange(normaliseRange({ r: from.r, c: from.c }, moved))
            : formatA1(moved.r, moved.c);
        const next = insertReference(draft, slot, text);
        setPoint({ r: moved.r, c: moved.c, slot: next.slot });
        setDraft(next.draft, next.caret, el);
        return;
      }
    }
    if (dir && editing.origin === 'type' && !draft.startsWith('=')) {
      e.preventDefault();
      commit(dir);
    }
  };

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!c.editing) return;
    c.setEditing({ ...c.editing, draft: e.target.value });
    setCaret(e.target.selectionStart ?? e.target.value.length);
    setPoint(null);
    setPick(0);
    setError(null);
    setOptionsClosed(false);
    setCompletionDropped(false);
  };

  return {
    error,
    pick,
    setPick,
    matches,
    options,
    completion,
    pickOption: (value: string) => pickOption(value),
    caret,
    setCaret,
    onKeyDown,
    onChange,
    accept,
    save: () => commit('none'),
    insertText: (text: string) => {
      if (!c.editing) {
        const { active } = c.selectionNow();
        const own = inputTextAt(c, active.r, active.c);
        actions.startEdit('cell', own + text);
        setCaret(own.length + text.length);
        return;
      }
      const at = Math.min(caret, draft.length);
      setDraft(draft.slice(0, at) + text + draft.slice(at), at + text.length);
    },
  };
}
