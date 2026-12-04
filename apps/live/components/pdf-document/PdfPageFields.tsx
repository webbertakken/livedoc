'use client';

// A PDF page's fields as controls (docs/specs/035-pdf-documents/fields.md "Filling"; "Keyboard and accessibility"): a
// real control over each place a field shows, named for the field, placed through the matrix the page was drawn with.
// The page draws every value itself, so a control shows its value only while it holds the keys; a list the page cannot
// draw (none or several chosen) is LiveDoc's own list over it, in every mode. A text field's value is sent when it is
// left, on Enter, or once typing rests; a tick, a radio button and a choice as they are pressed. Each control carries
// its page and its place in the page's tab order, which Tab and ⇧Tab move through; a read-only field is a control said
// read-only that takes nothing; Highlight fields tints every fillable one. A picture field is a button that asks for
// a picture, Delete or ⌫ emptying it ("Picture fields").
import {
  Fragment,
  useId,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  FieldBehaviour,
  type FieldValue,
  type PageField,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { shownValue } from '@/lib/pdf-document/pdf-field-fill';
import { isFillable } from '@/lib/pdf-document/pdf-field-tabbing';
import type { PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';
import { PdfFieldDatePicker, PdfFieldScriptMark } from './PdfFieldMarks';
import { PdfFieldText, UNTIL_FOCUSED } from './PdfFieldText';
import { linkBox, percentStyle } from './PdfPageLinks';

type Value = FieldValue['value'];

/** The tallest a control's words are, in points: a field's own size where it is smaller. */
const FIELD_TEXT_MAX_PT = 12;
/** A field's words fill this much of a single line's height. */
const FIELD_TEXT_SHARE = 0.7;

// A tick box or a radio button: the page draws its state; the control is its place, and a ring when it has the keys.
const PRESSABLE =
  'cursor-pointer appearance-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** Whether a field is a control: one a person fills, or would but that the file makes it read-only. */
const isControl = (field: PageField): boolean => isFillable({ ...field, readOnly: false });

// Highlight fields: a light fill the page's words read through, edged at 3:1 just outside the file's own border; a
// required field's edge twice as wide.
const TINT = 'pointer-events-none absolute bg-(--pdf-field)/50';
const TINT_EDGE = 'outline outline-offset-1 outline-(--pdf-field-edge)';
const TINT_REQUIRED = 'outline-2 outline-offset-1 outline-(--pdf-field-required)';

/** Tab or ⇧Tab in a field: the order's next stop takes the keys, else the page's own Tab goes on. */
function tabbing(filling: PdfPageFilling) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof HTMLElement)) return;
    const { pdfField, pdfFieldPage, pdfFieldAt } = event.target.dataset;
    if (pdfField === undefined || pdfFieldPage === undefined || pdfFieldAt === undefined) return;
    const from = { page: Number(pdfFieldPage), at: Number(pdfFieldAt), name: pdfField };
    if (filling.tab(from, event.shiftKey)) event.preventDefault();
  };
}

/** Whether the page cannot draw a list's value: none or several chosen in LiveDoc (fields.md "Filling"). */
const undrawnList = (field: PageField, filling: PdfPageFilling): boolean => {
  const held = filling.filled.get(field.name)?.value;
  return (
    field.type === 'list' && held !== undefined && typeof held !== 'string' && held.length !== 1
  );
};

const nameOf = (field: PageField): string => field.label || field.name;

/** What a picture field says it does; where no picture may be sent, why it takes none (fields.md "Picture fields"). */
export const PICTURE_FIELD_COPY = {
  choose: 'Choose a picture',
  none: 'Pictures can’t be added here.',
} as const;

// A press on a field is the field's: no selection, tool or mark on the page under it hears it.
const keepPress = (event: PointerEvent) => event.stopPropagation();

export function PdfPageFields({
  index,
  matrix,
  width,
  height,
  cssPerPoint,
  fields,
  filling,
}: {
  index: number;
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  cssPerPoint: number;
  fields: readonly PageField[];
  filling: PdfPageFilling;
}) {
  // Radio buttons are grouped by their field, on this page.
  const group = useId();
  const controls = fields.map((field, at): ReactNode => {
    if (!isControl(field)) return null;
    const undrawn = undrawnList(field, filling);
    if (!filling.filling && !undrawn) return null;
    const box = linkBox(matrix, field.rect, width, height);
    const shown = shownValue(filling.filled, field);
    const pointsHigh = (box.height / 100) * height;
    const fontSize =
      Math.min(
        FIELD_TEXT_MAX_PT,
        field.multiline ? FIELD_TEXT_MAX_PT : pointsHigh * FIELD_TEXT_SHARE,
      ) * cssPerPoint;
    const place: CSSProperties = { ...percentStyle(box), fontSize };
    // A read-only field takes nothing.
    // A picture field takes none where no picture may be sent.
    const fixed = field.readOnly || (field.type === 'picture' && !filling.choosePicture);
    const send = (value: Value) => !fixed && filling.fill(index, field, value, shown);
    const tint =
      filling.filling && filling.highlight && !fixed ? (
        <div
          aria-hidden="true"
          data-pdf-field-tint={field.name}
          className={`${TINT} ${field.required ? TINT_REQUIRED : TINT_EDGE} ${field.type === 'radio' ? 'rounded-full' : ''}`}
          style={percentStyle(box)}
        />
      ) : null;
    const below: CSSProperties = { left: `${box.left}%`, top: `${box.top + box.height}%` };
    // A date field's picker, and the mark of a script not run, while fields take values.
    const datePicker = filling.filling ? FieldBehaviour.plainDate(field.behaviour) : null;
    const extras = filling.filling ? (
      <>
        {datePicker ? (
          <PdfFieldDatePicker
            name={nameOf(field)}
            format={datePicker}
            place={{
              left: `calc(${box.left + box.width}% - 18px)`,
              top: `${box.top}%`,
              width: '16px',
              height: `${box.height}%`,
            }}
            send={send}
          />
        ) : null}
        {field.behaviour.scripted > 0 ? (
          <PdfFieldScriptMark
            name={nameOf(field)}
            place={{
              left: `calc(${box.left + box.width}% - 6px)`,
              top: `calc(${box.top}% - 6px)`,
              width: '12px',
              height: '12px',
            }}
          />
        ) : null}
      </>
    ) : null;
    const common = {
      'aria-label': nameOf(field),
      'aria-required': field.required || undefined,
      'aria-readonly': fixed || undefined,
      'data-pdf-field': field.name,
      'data-pdf-field-page': index,
      'data-pdf-field-at': at,
      disabled: !filling.filling,
      tabIndex: fixed ? -1 : undefined,
      onPointerDown: keepPress,
    };
    const control = ((): ReactNode => {
      switch (field.type) {
        case 'text':
          return (
            <Fragment key={at}>
              <PdfFieldText
                field={field}
                shown={typeof shown === 'string' ? shown : ''}
                place={place}
                cellPx={
                  field.comb && field.maxLength > 0
                    ? ((box.width / 100) * width * cssPerPoint) / field.maxLength
                    : 0
                }
                common={common}
                below={below}
                send={send}
                leave={filling.leave}
                options={
                  fixed
                    ? undefined
                    : filling.remembered.offered(field, typeof shown === 'string' ? shown : '')
                }
                remember={fixed ? undefined : (value) => filling.remembered.remember(field, value)}
              />
              {extras}
            </Fragment>
          );
        case 'tick-box':
          return (
            <input
              key={at}
              type="checkbox"
              {...common}
              checked={shown !== 'Off'}
              className={`absolute ${PRESSABLE} ${fixed ? 'pointer-events-none' : ''}`}
              style={place}
              onChange={(event) => send(event.target.checked ? field.onValue : 'Off')}
              onKeyDown={(event) => {
                // Enter ticks and unticks, as Acrobat's does (keyboard-shortcuts.md "Fields").
                if (event.key !== 'Enter') return;
                event.preventDefault();
                send(shown === 'Off' ? field.onValue : 'Off');
              }}
            />
          );
        case 'radio':
          return (
            <input
              key={at}
              type="radio"
              {...common}
              name={`${group}${field.name}`}
              value={field.onValue}
              checked={shown === field.onValue}
              className={`absolute ${PRESSABLE} ${fixed ? 'pointer-events-none' : ''}`}
              style={place}
              onChange={() => send(field.onValue)}
            />
          );
        case 'dropdown':
          return field.ownValue ? (
            <Fragment key={at}>
              <PdfFieldText
                field={field}
                shown={typeof shown === 'string' ? shown : ''}
                place={place}
                cellPx={0}
                common={common}
                send={send}
                below={below}
                leave={filling.leave}
                options={field.options.map((option) => option.label)}
              />
              {extras}
            </Fragment>
          ) : (
            <select
              key={at}
              {...common}
              value={typeof shown === 'string' ? shown : ''}
              className={`absolute ${UNTIL_FOCUSED} ${fixed ? 'pointer-events-none' : ''}`}
              style={place}
              onChange={(event) => send(event.target.value)}
            >
              {field.options.some((option) => option.label === shown) ? null : (
                <option value={typeof shown === 'string' ? shown : ''}>{shown}</option>
              )}
              {field.options.map((option) => (
                <option key={option.label} value={option.label}>
                  {option.label}
                </option>
              ))}
            </select>
          );
        case 'list':
          return (
            <select
              key={at}
              {...common}
              multiple={field.severalChoices}
              // A list is a list box, never a dropdown, whatever it takes.
              size={Math.max(2, field.options.length)}
              data-pdf-field-undrawn={undrawn || undefined}
              value={
                field.severalChoices
                  ? typeof shown === 'string'
                    ? [shown]
                    : [...shown]
                  : typeof shown === 'string'
                    ? shown
                    : (shown[0] ?? '')
              }
              className={`absolute ${undrawn ? 'bg-(--pdf-paper) text-(--pdf-paper-ink) outline-none focus:ring-2 focus:ring-(--office-focus)' : UNTIL_FOCUSED} ${fixed ? 'pointer-events-none' : ''}`}
              style={place}
              onChange={(event) => {
                send([...event.target.selectedOptions].map((option) => option.value));
              }}
            >
              {field.options.map((option) => (
                <option key={option.label} value={option.label}>
                  {option.label}
                </option>
              ))}
            </select>
          );
        case 'picture':
          return (
            <button
              key={at}
              type="button"
              {...common}
              aria-description={
                filling.choosePicture ? PICTURE_FIELD_COPY.choose : PICTURE_FIELD_COPY.none
              }
              className={`absolute ${PRESSABLE} ${fixed ? 'pointer-events-none' : ''}`}
              style={place}
              onClick={() => {
                if (!fixed) void filling.choosePicture?.(index, field);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Delete' && event.key !== 'Backspace') return;
                event.preventDefault();
                send('');
              }}
            />
          );
        default:
          return null;
      }
    })();
    return control ? (
      <Fragment key={at}>
        {tint}
        {control}
      </Fragment>
    ) : null;
  });
  if (!controls.some(Boolean)) return null;
  // The controls lie on the page as they would without it: it only hears Tab.
  return (
    <div className="contents" onKeyDown={tabbing(filling)}>
      {controls}
    </div>
  );
}
