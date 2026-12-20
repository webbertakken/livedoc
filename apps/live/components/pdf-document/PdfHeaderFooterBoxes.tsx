'use client';

// The header and footer dialog's boxes (docs/specs/035-pdf-documents/document-tools.md "The dialog"): six boxes as two
// rows of three, Header then Footer; Different on even pages, which shows Odd pages and Even pages as two tabs of six;
// Insert token and Insert page number, which put a token or a pattern at the caret of the box last in focus; and Date
// format.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  HEADER_FOOTER_TOKENS,
  HeaderFooter,
  type HeaderDateFormat,
  type HeaderFooterBox,
  type HeaderFooterToken,
} from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import {
  PDF_PAGE_NUMBER_PATTERNS,
  PdfHeaderFooterCopy,
  PdfHeaderFooterForm,
  tokenText,
} from '@/lib/pdf-document/pdf-header-footer';

const BOX =
  'block min-h-16 w-full resize-y rounded-control border border-(--office-line) bg-transparent px-2 py-1 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:text-base';
const LEGEND = 'mb-2 text-body font-medium';
const TAB =
  'touch-target relative h-field rounded-full px-4 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-selected:bg-(--office-pressed) aria-selected:text-(--office-pressed-ink)';
// A menu's first entry: its name, which inserts nothing.
const NONE = '';

const ROWS: readonly { name: string; boxes: readonly HeaderFooterBox[] }[] = [
  { name: PdfHeaderFooterCopy.header, boxes: ['headerLeft', 'headerCentre', 'headerRight'] },
  { name: PdfHeaderFooterCopy.footer, boxes: ['footerLeft', 'footerCentre', 'footerRight'] },
];
const SIDE_OF: Record<string, string> = {
  Left: PdfHeaderFooterCopy.left,
  Centre: PdfHeaderFooterCopy.centre,
  Right: PdfHeaderFooterCopy.right,
};

/** Which six the boxes show: the set's own (the odd pages' where it differs), or the even pages'. */
type Six = 'boxes' | 'evenBoxes';

export function PdfHeaderFooterBoxes({
  form,
  date,
  numbered = false,
  onChange,
}: {
  // Opened by Page numbers: the caret starts after the footer's page number.
  numbered?: boolean;
  form: PdfHeaderFooterForm;
  // The set's own date, `yyyy-mm-dd`, which each date format is shown as.
  date: string;
  onChange: (form: PdfHeaderFooterForm) => void;
}) {
  const id = useId();
  const [shown, setShown] = useState<Six>('boxes');
  const six: Six = form.differs ? shown : 'boxes';
  const fields = useRef(new Map<HeaderFooterBox, HTMLTextAreaElement>());
  // The box last in focus, and its caret: where Insert token and Insert page number put words.
  const last = useRef<{ six: Six; box: HeaderFooterBox; from: number; to: number }>({
    six: 'boxes',
    box: 'footerCentre',
    from: form.boxes.footerCentre.length,
    to: form.boxes.footerCentre.length,
  });
  const placing = useRef<{ box: HeaderFooterBox; at: number } | null>(null);
  const keepCaret = (box: HeaderFooterBox, element: HTMLTextAreaElement) => {
    last.current = { six, box, from: element.selectionStart, to: element.selectionEnd };
  };
  const insert = (text: string) => {
    const at = last.current.six === six ? last.current : { ...last.current, six, from: 0, to: 0 };
    const words = form[six][at.box];
    const caret = at.from + text.length;
    last.current = { six, box: at.box, from: caret, to: caret };
    placing.current = { box: at.box, at: caret };
    onChange({
      ...form,
      [six]: { ...form[six], [at.box]: words.slice(0, at.from) + text + words.slice(at.to) },
    });
  };
  // The caret put after what was inserted, as the box shows its new words: before anything else is typed.
  useLayoutEffect(() => {
    const place = placing.current;
    if (!place) return;
    const element = fields.current.get(place.box);
    if (!element || element.value.length < place.at) return;
    placing.current = null;
    element.focus();
    element.setSelectionRange(place.at, place.at);
  });
  // Page numbers' caret, after the dialog has placed its own focus on its first field.
  useEffect(() => {
    if (!numbered) return;
    const frame = requestAnimationFrame(() => {
      const element = fields.current.get('footerCentre');
      element?.focus();
      element?.setSelectionRange(element.value.length, element.value.length);
    });
    return () => cancelAnimationFrame(frame);
  }, [numbered]);
  const dates = PdfHeaderFooterForm.dateFormats(date);
  const tabs = form.differs ? (
    <div role="tablist" aria-label={PdfHeaderFooterCopy.differs} className="flex gap-1">
      {(['boxes', 'evenBoxes'] as const).map((each) => (
        <button
          key={each}
          type="button"
          role="tab"
          id={`${id}-${each}`}
          aria-selected={six === each}
          aria-controls={`${id}-six`}
          className={TAB}
          onClick={() => setShown(each)}
        >
          {each === 'boxes' ? PdfHeaderFooterCopy.oddPages : PdfHeaderFooterCopy.evenPages}
        </button>
      ))}
    </div>
  ) : null;
  return (
    <div className="flex flex-col gap-3">
      <label className={PANEL_CHECK_ROW}>
        <input
          type="checkbox"
          className={PANEL_CHECK}
          checked={form.differs}
          onChange={(event) => {
            onChange({ ...form, differs: event.target.checked });
            if (!event.target.checked) setShown('boxes');
          }}
        />
        {PdfHeaderFooterCopy.differs}
      </label>
      {tabs}
      <div
        id={`${id}-six`}
        {...(form.differs ? { role: 'tabpanel', 'aria-labelledby': `${id}-${six}` } : {})}
        className="flex flex-col gap-3"
      >
        {ROWS.map((row) => (
          <fieldset key={row.name}>
            <legend className={LEGEND}>{row.name}</legend>
            <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
              {row.boxes.map((box) => (
                <label
                  key={box}
                  className="flex flex-col gap-1 text-supporting text-(--office-muted)"
                >
                  <span aria-hidden="true">{SIDE_OF[box.replace(/^(header|footer)/, '')]}</span>
                  <textarea
                    ref={(element) => {
                      if (element) fields.current.set(box, element);
                      else fields.current.delete(box);
                    }}
                    aria-label={HeaderFooter.boxName(box)}
                    className={BOX}
                    value={form[six][box]}
                    maxLength={500}
                    onChange={(event) => {
                      keepCaret(box, event.target);
                      onChange({ ...form, [six]: { ...form[six], [box]: event.target.value } });
                    }}
                    onSelect={(event) => keepCaret(box, event.currentTarget)}
                    onFocus={(event) => keepCaret(box, event.currentTarget)}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <OfficeDialogSelect<HeaderFooterToken | typeof NONE>
          label={PdfHeaderFooterCopy.insertToken}
          hideLabel
          value={NONE}
          options={[NONE, ...HEADER_FOOTER_TOKENS]}
          labelOf={(token) =>
            token === NONE ? PdfHeaderFooterCopy.insertToken : PdfHeaderFooterCopy.tokens[token]
          }
          onChange={(token) => {
            if (token !== NONE) insert(tokenText(token));
          }}
        />
        <OfficeDialogSelect<string>
          label={PdfHeaderFooterCopy.insertPattern}
          hideLabel
          value={NONE}
          options={[NONE, ...PDF_PAGE_NUMBER_PATTERNS.map(({ words }) => words)]}
          labelOf={(words) =>
            words === NONE
              ? PdfHeaderFooterCopy.insertPattern
              : (PDF_PAGE_NUMBER_PATTERNS.find((each) => each.words === words)?.shown ?? words)
          }
          onChange={(words) => {
            if (words !== NONE) insert(words);
          }}
        />
        <OfficeDialogSelect<HeaderDateFormat>
          label={PdfHeaderFooterCopy.dateFormat}
          value={form.dateFormat}
          options={dates.map(({ format }) => format)}
          labelOf={(format) => dates.find((each) => each.format === format)?.shown ?? format}
          onChange={(dateFormat) => onChange({ ...form, dateFormat })}
        />
      </div>
    </div>
  );
}
