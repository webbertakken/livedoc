'use client';

// The formula bar (docs/specs/029-sheets/sheet.md "Formula bar"): the name box (the selection; a reference or range
// typed there and Enter selects it) and fx with the active cell's input as typed, edited there as in the cell. A
// spilled cell shows its formula greyed. Read-only for someone who may not edit.
import { readWorkbook } from '@/components/sheets/read-workbook';
import { NameBoxList } from './NameBoxList';
import { useFormulaBarHeight } from './useFormulaBarHeight';
import { focusOpenEdit } from './focus-open-edit';
import { useEffect, useRef, useState } from 'react';
import {
  findRangeName,
  formatRange,
  idRangeOf,
  parseRangeText,
  posRangeOf,
  rangeNameProblem,
  sameName,
  type GridRange,
  type SheetLayout,
} from '@livedoc/sheets';
import { SHAPE_REFUSED, useSheetController } from './sheet-controller';
import { ColouredDraft, FunctionAssist } from './SheetCellEditor';
import { FormulaPreview } from './FormulaPreview';
import { inputTextAt, type SheetActions } from './useSheetActions';
import { goToNamed, listedNames, otherLayouts } from './named-ranges';
import { useSheetNavigation, type OpenSheetAt } from './sheet-navigation';
import type { FormulaInput } from './useFormulaInput';
import { formulaKey } from './formula-keys';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { debugLog } from '@/lib/debug-log';

// The named range that is exactly `range`, if one is.
function nameOfRange(layout: SheetLayout, range: GridRange): string | null {
  for (const x of layout.names ?? []) {
    const at = posRangeOf(layout, x);
    if (at && at.r1 === range.r1 && at.c1 === range.c1 && at.r2 === range.r2 && at.c2 === range.c2)
      return x.name;
  }
  return null;
}

// The name box's Enter (sheet.md "Formula bar"): a reference or range selects it; a name the workbook has selects its
// range (opening its sheet, surface.md D129); a new name names the selection, or says why it cannot.
function enterNameBox(
  c: ReturnType<typeof useSheetController>,
  actions: SheetActions,
  open: OpenSheetAt | null,
  text: string,
): void {
  if (!text) return;
  const target = parseRangeText(text);
  if (target) {
    if (target.r2 < c.grid.rows && target.c2 < c.grid.cols) actions.goTo(target);
    else c.toast(`There is no ${text.toUpperCase()} on this sheet`);
    return;
  }
  const layout = c.sheet.layout;
  const named = findRangeName(layout, text);
  const at = named && posRangeOf(layout, named);
  if (at) return actions.goTo(at);
  const elsewhere = open && listedNames(c, open).find((x) => sameName(x.name, text));
  if (elsewhere) return goToNamed(c, actions.goTo, open, elsewhere);
  // Naming is a change to the sheet's layout: an Editor's (docs/specs/029-sheets/sheet.md "Who may do what"),
  // said rather than swallowed, as any other shape change is.
  if (!c.canShape) return c.toast(SHAPE_REFUSED);
  const problem = rangeNameProblem(text, layout, { others: otherLayouts(c) });
  if (problem) return c.toast(problem);
  const sel = c.selection.ranges[c.selection.ranges.length - 1]!;
  const ids = idRangeOf(layout, sel.r1, sel.c1, sel.r2, sel.c2);
  if (ids) c.write({ kind: 'layout', changes: [{ k: 'name', name: text, range: ids }] }, 'Name');
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function SheetFormulaBar({
  actions,
  input,
}: {
  actions: SheetActions;
  input: FormulaInput;
}) {
  const c = useSheetController();
  const range = c.selection.ranges[c.selection.ranges.length - 1]!;
  // The selection, or its name when it is exactly a named range (sheet.md "Named ranges").
  const name = nameOfRange(c.sheet.layout, range) ?? formatRange(range);
  const [box, setBox] = useState<string | null>(null);
  const open = useSheetNavigation();
  const barRef = useRef<HTMLTextAreaElement | null>(null);
  const editing = c.editing;
  const { r, c: col } = c.selection.active;
  // A spilled cell: its owner's formula, greyed.
  const owner = readWorkbook(c.version, () => c.workbook.spillOwnerAt(c.sheet.id, r, col));
  const shown = editing
    ? editing.draft
    : owner
      ? inputTextAt(c, owner.r, owner.c)
      : inputTextAt(c, r, col);
  const { lines, max, handle, step } = useFormulaBarHeight(shown, c.view.height);
  // Ctrl+Up and Ctrl+Down in the input step the bar's height (surface.md "Formula bar", D815); true when taken.
  const resized = (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const own = formulaKey(e, currentOfficePlatform().platform);
    if (own !== 'barTaller' && own !== 'barShorter') return false;
    e.preventDefault();
    e.stopPropagation();
    step(own === 'barTaller' ? 1 : -1);
    debugLog('[sheet] formula bar resized', { key: own });
    return true;
  };
  useEffect(() => {
    if (editing?.origin === 'bar') barRef.current?.focus();
  }, [editing?.origin]);
  const backToEdit = () => focusOpenEdit(c.sheet.id);
  return (
    <div
      data-keeps-escape
      // The Plan tour's Formulas step points here.
      data-sheet-formula-bar
      className="relative flex shrink-0 items-start border-b text-body"
      style={{ minHeight: 28, borderColor: c.palette.cardBorder, color: c.palette.text }}
      onPointerDown={stop}
      onDoubleClick={stop}
    >
      <input
        aria-label="Name box"
        // A small rounded field, as the name box reads in a modern spreadsheet.
        className="my-[2px] ml-1.5 h-chip w-20 shrink-0 rounded-control border px-2 text-center font-mono text-supporting outline-none transition focus:ring-2"
        style={
          {
            borderColor: c.palette.cardBorder,
            backgroundColor: c.palette.column,
            '--tw-ring-color': `color-mix(in srgb, ${c.palette.focus} 35%, transparent)`,
          } as React.CSSProperties
        }
        value={box ?? name}
        onFocus={() => setBox(name)}
        onBlur={() => setBox(null)}
        onChange={(e) => setBox(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            // An open edit is saved first, as a press on another cell saves it; one that cannot be saved (a formula
            // missing its bracket) keeps the edit, back in it with its error, rather than stranding it open while the
            // selection moves on and every key after it goes nowhere.
            if (editing && !input.save()) {
              // The Enter is the name box's: left to the browser, it typed a new line into the edit it returns to.
              e.preventDefault();
              setBox(null);
              backToEdit();
              return;
            }
            enterNameBox(c, actions, open, (box ?? '').trim());
            setBox(null);
            c.focusGrid();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setBox(null);
            if (editing) backToEdit();
            else c.focusGrid();
          }
        }}
      />
      <NameBoxList
        names={() => listedNames(c, open)}
        goTo={(target) => {
          goToNamed(c, actions.goTo, open, target);
          c.focusGrid();
        }}
        colour={c.palette.muted}
      />
      <span
        className="ml-1.5 flex h-row w-8 shrink-0 items-center justify-center border-l font-serif text-body italic"
        style={{ color: c.palette.muted, borderColor: c.palette.cardBorder }}
        aria-hidden
      >
        fx
      </span>
      <div className="relative min-w-0 flex-1">
        {editing?.origin === 'bar' ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 whitespace-pre-wrap break-words px-1 py-1.5 font-mono"
            >
              <ColouredDraft draft={editing.draft} />
            </div>
            <textarea
              ref={barRef}
              data-sheet-editor={c.sheet.id}
              aria-label="Formula bar"
              value={editing.draft}
              spellCheck={false}
              rows={lines}
              onChange={input.onChange}
              onKeyDown={(e) => {
                if (!resized(e)) input.onKeyDown(e);
              }}
              onSelect={(e) => input.setCaret(e.currentTarget.selectionStart ?? 0)}
              className="relative block w-full resize-none bg-transparent px-1 py-1.5 font-mono outline-none"
              style={{ color: 'transparent', caretColor: c.palette.text }}
            />
            <FunctionAssist
              input={input}
              draft={editing.draft}
              onPick={(n) => input.accept(n, barRef.current)}
            />
            <FormulaPreview place="bar" />
            {input.error ? (
              <div
                role="alert"
                className="absolute left-0 top-full z-20 mt-1 rounded-control bg-red-600 px-2 py-1 text-supporting text-white shadow"
              >
                {input.error.message}
              </div>
            ) : null}
          </>
        ) : (
          <textarea
            aria-label="Formula bar"
            readOnly={!c.canEdit || !!owner}
            value={shown}
            rows={lines}
            spellCheck={false}
            className="block w-full resize-none bg-transparent px-1 py-1.5 font-mono outline-none"
            style={{ color: owner ? c.palette.muted : undefined }}
            onFocus={() => {
              if (c.canEdit && !owner && !editing) actions.startEdit('bar');
            }}
            onChange={() => {}}
            onKeyDown={resized}
          />
        )}
      </div>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Formula bar height"
        aria-valuemin={1}
        aria-valuemax={max}
        aria-valuenow={lines}
        tabIndex={0}
        data-formula-bar-handle
        className="absolute inset-x-0 -bottom-1 z-10 h-2 cursor-row-resize focus-visible:bg-sky-500/40"
        {...handle}
      />
    </div>
  );
}
