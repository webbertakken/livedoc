'use client';

// The in-place cell editor (docs/specs/029-sheets/sheet.md "Editing", "Writing formulas"): a textarea over the
// cell, grown with its text, whose references show in their colours through an overlay drawn underneath (the
// textarea's own text is transparent, its caret not). Under it, the function list while a name is typed, the
// argument hint inside a call, and the reason a formula cannot be saved.
import { readWorkbook } from '@/components/sheets/read-workbook';
import { useEffect, useId, useRef } from 'react';
import {
  FUNCTION_DOCS,
  argumentSeparatorOf,
  formatA1,
  formulaSyntaxOf,
  formulaToLocale,
  wrapLines,
  SHEET_TEXT_FONT,
  themedFormat,
} from '@livedoc/sheets';
import { argumentAt, argumentSlot, refSpans } from './formula-assist';
import { useSheetController } from './sheet-controller';
import { cellBox, mergeAt } from './sheet-geometry';
import { cellColours, isLightColor, resolveFontStack } from '@livedoc/document';
import { sheetFontStack } from '@/lib/spreadsheet/spreadsheet-fonts';
import { fontPx } from './SheetCells';
import { useFunctionHelpCompact, useFunctionHelpHidden } from './function-help-pref';
import { FunctionHelpChevron } from './FunctionHelpChevron';
import { FormulaPreview } from './FormulaPreview';
import { NamedFunctionHint } from './NamedFunctionHint';
import type { FormulaInput } from './useFormulaInput';

// The draft with each reference wrapped in its colour, for the overlay (and the formula bar).
export function ColouredDraft({ draft }: { draft: string }) {
  const spans = refSpans(draft);
  const out: React.ReactNode[] = [];
  let at = 0;
  spans.forEach((s, i) => {
    if (s.start > at) out.push(draft.slice(at, s.start));
    out.push(
      <span key={i} style={{ color: s.colour }}>
        {draft.slice(s.start, s.end)}
      </span>,
    );
    at = s.end;
  });
  out.push(draft.slice(at));
  // A trailing newline needs a character after it to be drawn.
  return (
    <>
      {out}
      {draft.endsWith('\n') ? ' ' : null}
    </>
  );
}

export function FunctionAssist({
  input,
  draft,
  onPick,
}: {
  input: FormulaInput;
  draft: string;
  onPick: (name: string) => void;
}) {
  const c = useSheetController();
  // The hint is written as the locale writes formulas (formulas.md "Locale").
  const syntax = formulaSyntaxOf(c.locale);
  const separator = argumentSeparatorOf(syntax);
  // The spreadsheet's named functions are helped as the built-in ones are (formulas.md "Named functions").
  const named = readWorkbook(c.version, () => c.workbook.functionList());
  const arg = argumentAt(draft, input.caret, separator, new Set(named.map((f) => f.name)));
  const namedOf = (name: string) => named.find((f) => f.name === name);
  const helpHidden = useFunctionHelpHidden();
  const compact = useFunctionHelpCompact();
  // A dropdown cell's options matching the typing (data-validation.md "Using a dropdown").
  if (input.options)
    return (
      <ul
        role="listbox"
        aria-label="Options"
        className="absolute left-0 top-full z-20 mt-1 max-h-64 w-56 overflow-auto rounded-menu border py-1 text-body shadow-lg"
        style={{
          backgroundColor: c.palette.surface,
          borderColor: c.palette.border,
          color: c.palette.text,
        }}
      >
        {input.options.map(({ label, value }, i) => (
          <li
            key={label}
            role="option"
            aria-selected={i === input.pick}
            className="min-h-row cursor-pointer px-3 py-1"
            style={i === input.pick ? { backgroundColor: c.palette.column } : undefined}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              input.pickOption(value);
            }}
          >
            {label}
          </li>
        ))}
      </ul>
    );
  if (input.matches)
    return (
      <ul
        role="listbox"
        aria-label="Functions"
        className="absolute left-0 top-full z-20 mt-1 max-h-64 w-72 overflow-auto rounded-menu border py-1 text-body shadow-lg"
        style={{
          backgroundColor: c.palette.surface,
          borderColor: c.palette.border,
          color: c.palette.text,
        }}
      >
        {input.matches.names.map((name, i) => (
          <li
            key={name}
            role="option"
            aria-selected={i === input.pick}
            className="min-h-row cursor-pointer px-3 py-1"
            style={i === input.pick ? { backgroundColor: c.palette.column } : undefined}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onPick(name);
            }}
          >
            <span data-function-name>{name}</span>
            <span className="ml-2" style={{ color: c.palette.muted }}>
              {input.matches!.ranges.has(name)
                ? 'Named range'
                : (FUNCTION_DOCS[name]?.summary ?? namedOf(name)?.description ?? 'Named function')}
            </span>
          </li>
        ))}
      </ul>
    );
  const ownFn = arg && !Object.prototype.hasOwnProperty.call(FUNCTION_DOCS, arg.name);
  if (arg && ownFn && !helpHidden) {
    const fn = namedOf(arg.name);
    return fn ? (
      <NamedFunctionHint fn={fn} index={arg.index} separator={separator} compact={compact} />
    ) : null;
  }
  if (arg && !helpHidden) {
    const doc = FUNCTION_DOCS[arg.name]!;
    const slot = argumentSlot(arg.name, arg.index);
    return (
      <div
        role="note"
        className="absolute left-0 top-full z-20 mt-1 w-80 rounded-menu border py-2 pl-3 pr-6 text-body shadow-lg"
        style={{
          backgroundColor: c.palette.surface,
          borderColor: c.palette.border,
          color: c.palette.text,
        }}
      >
        <FunctionHelpChevron compact={compact} />
        <div className="font-mono">
          {arg.name}(
          {doc.args.map((a, i) => (
            <span key={i} style={i === slot ? { fontWeight: 700 } : { color: c.palette.muted }}>
              {i > 0 ? `${separator} ` : ''}
              {a}
            </span>
          ))}
          )
        </div>
        {compact ? null : (
          <>
            <div className="mt-1" style={{ color: c.palette.muted }}>
              {doc.summary}
            </div>
            <div className="mt-1 font-mono text-supporting" style={{ color: c.palette.muted }}>
              {formulaToLocale(doc.example, syntax)}
            </div>
          </>
        )}
      </div>
    );
  }
  return null;
}

/** What a screen reader hears of the column's offer, before the text (Enter or Tab takes it). */
export const AUTOCOMPLETE_SAID = 'Autocomplete, Enter to accept:';

// The editor's padding either side of its text (`px-1.5`).
const EDITOR_PAD_PX = 6;

export function SheetCellEditor({
  input,
  fontFamily,
}: {
  input: FormulaInput;
  fontFamily?: string;
}) {
  const c = useSheetController();
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const offerId = useId();
  const e = c.editing;
  useEffect(() => {
    const el = ref.current;
    if (!el || !e) return;
    el.focus({ preventScroll: true });
    const end = el.value.length;
    el.setSelectionRange(end, end);
    input.setCaret(end);
    // Only when an edit starts (its cell), not as the draft changes.
  }, [e?.r, e?.c, e?.origin]); // oxlint-disable-line react/exhaustive-deps
  if (!e || e.origin === 'bar') return null;
  const m = mergeAt(c.geometry, e.r, e.c);
  const box = cellBox(c.geometry, e.r, e.c, c.scroll, m);
  const rowId = c.sheet.layout.rows[e.r]!;
  const colId = c.sheet.layout.cols[e.c]!;
  const f = c.sheet.cells.get(`${rowId}:${colId}`)?.format;
  const px = fontPx(f);
  const lineH = Math.round(px * 1.3);
  // A cell that wraps keeps its width and grows down as its text wraps (sheet.md "Editing"): its lines are counted
  // in the room the editor's own padding leaves, with one to spare, past the first, for where the browser breaks a
  // line sooner. Any
  // other cell grows wider with its longest line, as far as the grid's edge, and taller with each line break.
  const wraps = f?.wr === 'w';
  // The rest of the column's text that completes the typing (settings.md "Suggestion controls"), shown muted.
  const offered = input.completion?.slice(e.draft.length) ?? '';
  const typed = (e.draft + offered).split('\n');
  const longest = Math.max(...typed.map((l) => l.length));
  const width = wraps
    ? box.w
    : Math.min(Math.max(box.w, longest * px * 0.6 + 16), Math.max(box.w, c.view.width - box.x - 8));
  const wrapped = wraps
    ? wrapLines(e.draft + offered, width - EDITOR_PAD_PX * 2, px, {
        font: f?.ff ?? c.font,
        bold: !!f?.b,
      }).length
    : 0;
  const lines = wraps ? (wrapped > 1 ? wrapped + 1 : 1) : typed.length;
  const height = Math.max(box.h, lines * lineH + 8);
  const text = {
    fontSize: px,
    lineHeight: `${lineH}px`,
    fontFamily: sheetFontStack(f?.ff) ?? fontFamily ?? resolveFontStack(SHEET_TEXT_FONT),
    fontWeight: f?.b ? 700 : undefined,
    fontStyle: f?.i ? ('italic' as const) : undefined,
  };
  // Drawn as the cell is (sheet.md "Readable cells"): its fill for this surface, its ink readable on it.
  const colours = cellColours(themedFormat(f, c.workbook.theme), {
    fill: c.palette.surface,
    ink: c.palette.text,
    dark: !isLightColor(c.palette.surface),
  });
  return (
    <div
      className="absolute z-[9]"
      style={{ left: box.x - 1, top: box.y - 1 }}
      onPointerDown={(ev) => ev.stopPropagation()}
    >
      <div
        className="relative rounded-[2px]"
        style={{
          width: width + 2,
          height: height + 2,
          backgroundColor: colours.fill ?? c.palette.surface,
          boxShadow: `0 0 0 2px ${c.palette.focus}, 0 4px 12px rgba(0,0,0,0.15)`,
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 whitespace-pre-wrap break-words px-1.5 py-1"
          style={{ ...text, color: colours.ink }}
        >
          {input.error ? (
            <>
              <ColouredDraft draft={e.draft.slice(0, input.error.at)} />
              {/* The part that cannot be read, underlined (sheet.md "Writing formulas"). */}
              <span style={{ textDecoration: 'underline wavy #dc2626' }}>
                {e.draft.slice(input.error.at) || ' '}
              </span>
            </>
          ) : (
            <>
              <ColouredDraft draft={e.draft} />
              {offered ? (
                <span data-autocomplete style={{ color: c.palette.muted }}>
                  {offered}
                </span>
              ) : null}
            </>
          )}
        </div>
        <textarea
          ref={ref}
          data-sheet-editor={c.sheet.id}
          aria-label={`Edit cell ${formatA1(e.r, e.c)}`}
          aria-describedby={offered ? offerId : undefined}
          value={e.draft}
          spellCheck={false}
          onChange={input.onChange}
          onKeyDown={input.onKeyDown}
          onSelect={(ev) => input.setCaret(ev.currentTarget.selectionStart ?? 0)}
          className="absolute inset-0 resize-none overflow-hidden whitespace-pre-wrap break-words border-0 bg-transparent px-1.5 py-1 outline-none"
          style={{ ...text, color: 'transparent', caretColor: colours.ink }}
        />
        {offered ? (
          <span id={offerId} className="sr-only">
            {`${AUTOCOMPLETE_SAID} ${input.completion}`}
          </span>
        ) : null}
        <FunctionAssist
          input={input}
          draft={e.draft}
          onPick={(name) => input.accept(name, ref.current)}
        />
        <FormulaPreview place="cell" />
      </div>
      {input.error ? (
        <div
          role="alert"
          className="mt-1 w-max max-w-80 rounded-control bg-red-600 px-2 py-1 text-supporting text-white shadow"
        >
          {input.error.message}
        </div>
      ) : null}
    </div>
  );
}
