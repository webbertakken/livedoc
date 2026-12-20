'use client';

// The header and footer dialog's fields (docs/specs/035-pdf-documents/document-tools.md "The dialog"): the six boxes
// as two rows of three, Header then Footer, with Insert token, which puts a token at the caret of the box last in
// focus, and Date format beside them; Font, Size, Colour and Underline; the margins in millimetres; and the pages.
import { useId, useLayoutEffect, useRef } from 'react';
import {
  HEADER_FOOTER_TOKENS,
  HeaderFooter,
  type HeaderDateFormat,
  type HeaderFooterBox,
  type HeaderFooterToken,
} from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import { PDF_DEFAULT_FONT_CHOICES } from '@/lib/pdf-document/pdf-default-font';
import {
  PdfHeaderFooterCopy,
  PdfHeaderFooterForm,
  tokenText,
  type PdfHeaderParity,
} from '@/lib/pdf-document/pdf-header-footer';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const BOX =
  'block min-h-16 w-full resize-y rounded-control border border-(--office-line) bg-transparent px-2 py-1 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:text-base';
const CONTROL =
  'h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const LEGEND = 'mb-2 text-body font-medium';
const SIDES = ['top', 'bottom', 'left', 'right'] as const;
const PARITIES: readonly PdfHeaderParity[] = ['all', 'odd', 'even'];
// The menu's first entry: its name, which inserts nothing.
const NO_TOKEN = '';

const ROWS: readonly { name: string; boxes: readonly HeaderFooterBox[] }[] = [
  { name: PdfHeaderFooterCopy.header, boxes: ['headerLeft', 'headerCentre', 'headerRight'] },
  { name: PdfHeaderFooterCopy.footer, boxes: ['footerLeft', 'footerCentre', 'footerRight'] },
];
const SIDE_OF: Record<string, string> = {
  Left: PdfHeaderFooterCopy.left,
  Centre: PdfHeaderFooterCopy.centre,
  Right: PdfHeaderFooterCopy.right,
};

export function PdfHeaderFooterFields({
  form,
  date,
  onChange,
}: {
  form: PdfHeaderFooterForm;
  // The set's own date, `yyyy-mm-dd`, which each date format is shown as.
  date: string;
  onChange: (form: PdfHeaderFooterForm) => void;
}) {
  const id = useId();
  const boxes = useRef(new Map<HeaderFooterBox, HTMLTextAreaElement>());
  // The box last in focus, and its caret: where Insert token puts a token.
  const last = useRef<{ box: HeaderFooterBox; from: number; to: number }>({
    box: 'footerCentre',
    from: form.boxes.footerCentre.length,
    to: form.boxes.footerCentre.length,
  });
  const placing = useRef<{ box: HeaderFooterBox; at: number } | null>(null);
  const set = (patch: Partial<PdfHeaderFooterForm>) => onChange({ ...form, ...patch });
  const keepCaret = (box: HeaderFooterBox, element: HTMLTextAreaElement) => {
    last.current = { box, from: element.selectionStart, to: element.selectionEnd };
  };
  const insert = (token: HeaderFooterToken) => {
    const { box, from, to } = last.current;
    const words = form.boxes[box];
    const text = tokenText(token);
    const caret = from + text.length;
    last.current = { box, from: caret, to: caret };
    placing.current = { box, at: caret };
    set({ boxes: { ...form.boxes, [box]: words.slice(0, from) + text + words.slice(to) } });
  };
  // The caret put after a token inserted, as the box shows its new words: before anything else is typed.
  useLayoutEffect(() => {
    const place = placing.current;
    if (!place) return;
    const element = boxes.current.get(place.box);
    if (!element || element.value.length < place.at) return;
    placing.current = null;
    element.focus();
    element.setSelectionRange(place.at, place.at);
  });
  const dates = PdfHeaderFooterForm.dateFormats(date);
  return (
    <div className="flex flex-col gap-4" data-pdf-header-fields="">
      {ROWS.map((row) => (
        <fieldset key={row.name}>
          <legend className={LEGEND}>{row.name}</legend>
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
            {row.boxes.map((box) => {
              const side = SIDE_OF[box.replace(/^(header|footer)/, '')]!;
              return (
                <label
                  key={box}
                  className="flex flex-col gap-1 text-supporting text-(--office-muted)"
                >
                  <span aria-hidden="true">{side}</span>
                  <textarea
                    ref={(element) => {
                      if (element) boxes.current.set(box, element);
                      else boxes.current.delete(box);
                    }}
                    aria-label={HeaderFooter.boxName(box)}
                    className={BOX}
                    value={form.boxes[box]}
                    maxLength={500}
                    onChange={(event) => {
                      keepCaret(box, event.target);
                      set({ boxes: { ...form.boxes, [box]: event.target.value } });
                    }}
                    onSelect={(event) => keepCaret(box, event.currentTarget)}
                    onFocus={(event) => keepCaret(box, event.currentTarget)}
                  />
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <OfficeDialogSelect<HeaderFooterToken | typeof NO_TOKEN>
          label={PdfHeaderFooterCopy.insertToken}
          hideLabel
          value={NO_TOKEN}
          options={[NO_TOKEN, ...HEADER_FOOTER_TOKENS]}
          labelOf={(token) =>
            token === NO_TOKEN ? PdfHeaderFooterCopy.insertToken : PdfHeaderFooterCopy.tokens[token]
          }
          onChange={(token) => {
            if (token !== NO_TOKEN) insert(token);
          }}
        />
        <OfficeDialogSelect<HeaderDateFormat>
          label={PdfHeaderFooterCopy.dateFormat}
          value={form.dateFormat}
          options={dates.map(({ format }) => format)}
          labelOf={(format) => dates.find((each) => each.format === format)?.shown ?? format}
          onChange={(dateFormat) => set({ dateFormat })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <OfficeDialogSelect
          label={PdfHeaderFooterCopy.font}
          value={form.font}
          options={PDF_DEFAULT_FONT_CHOICES}
          onChange={(font) => set({ font })}
        />
        <label className="flex items-center gap-2 text-body text-(--office-muted)">
          {PdfHeaderFooterCopy.size}
          <input
            className={FIELD}
            inputMode="decimal"
            value={form.size}
            onChange={(event) => set({ size: event.target.value })}
          />
        </label>
        <span className="flex items-center gap-2 text-body text-(--office-muted)">
          <span aria-hidden="true">{PdfHeaderFooterCopy.colour}</span>
          <OfficeDialogColourField
            label={PdfHeaderFooterCopy.colour}
            value={form.colour}
            className={CONTROL}
            onPick={(colour) => set({ colour: colour.toLowerCase() })}
          />
        </span>
        <label className={PANEL_CHECK_ROW}>
          <input
            type="checkbox"
            className={PANEL_CHECK}
            checked={form.underline}
            onChange={(event) => set({ underline: event.target.checked })}
          />
          {PdfHeaderFooterCopy.underline}
        </label>
      </div>
      <fieldset aria-describedby={`${id}-unit`}>
        <legend className={LEGEND}>{PdfHeaderFooterCopy.margins}</legend>
        <p id={`${id}-unit`} className="sr-only">
          {PdfHeaderFooterCopy.marginsUnit}
        </p>
        <div className="flex flex-wrap gap-3">
          {SIDES.map((side) => (
            <label key={side} className="flex items-center gap-2 text-body text-(--office-muted)">
              {PdfHeaderFooterCopy.sides[side]}
              <input
                className={FIELD}
                inputMode="decimal"
                value={form.margins[side]}
                aria-describedby={`${id}-unit`}
                onChange={(event) =>
                  set({ margins: { ...form.margins, [side]: event.target.value } })
                }
              />
              <span aria-hidden="true">mm</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={LEGEND}>{PdfHeaderFooterCopy.pages}</legend>
        <div className="flex flex-col gap-1">
          <label className={PAGES_OPTION}>
            <input
              type="radio"
              name={`${id}-pages`}
              className={PAGES_RADIO}
              checked={form.pages === 'all'}
              onChange={() => set({ pages: 'all' })}
            />
            {PdfHeaderFooterCopy.allPages}
          </label>
          <div className={PAGES_OPTION}>
            <input
              id={`${id}-range`}
              type="radio"
              name={`${id}-pages`}
              className={PAGES_RADIO}
              checked={form.pages === 'range'}
              onChange={() => set({ pages: 'range' })}
            />
            <label htmlFor={`${id}-range`}>{PdfHeaderFooterCopy.range}</label>
            <input
              aria-label={`${PdfHeaderFooterCopy.range}, from`}
              className={FIELD}
              inputMode="numeric"
              value={form.from}
              onChange={(event) => set({ pages: 'range', from: event.target.value })}
            />
            <span aria-hidden="true">{PdfHeaderFooterCopy.rangeTo}</span>
            <input
              aria-label={`${PdfHeaderFooterCopy.range}, ${PdfHeaderFooterCopy.rangeTo}`}
              className={FIELD}
              inputMode="numeric"
              value={form.to}
              onChange={(event) => set({ pages: 'range', to: event.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <OfficeDialogSelect<PdfHeaderParity>
              label={PdfHeaderFooterCopy.parityLabel}
              value={form.parity}
              options={PARITIES}
              labelOf={(parity) => PdfHeaderFooterCopy.parity[parity]}
              onChange={(parity) => set({ parity })}
            />
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={form.notFirst}
                onChange={(event) => set({ notFirst: event.target.checked })}
              />
              {PdfHeaderFooterCopy.notFirst}
            </label>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
