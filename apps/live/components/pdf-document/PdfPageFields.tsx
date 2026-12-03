'use client';

// A PDF page's fields as controls (docs/specs/035-pdf-documents/fields.md "Filling"; "Keyboard and accessibility"): a
// real control over each place a field shows, named for the field, placed through the matrix the page was drawn with.
// The page draws every value itself, so a control shows its value only while it holds the keys; a list the page cannot
// draw (none or several chosen) is LiveDoc's own list over it, in every mode. A text field's value is sent when it is
// left, on Enter, or once typing rests; a tick, a radio button and a choice as they are pressed.
import { Fragment, useId, type CSSProperties, type PointerEvent } from 'react';
import {
  FieldBehaviour,
  type FieldValue,
  type PageField,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { shownValue } from '@/lib/pdf-document/pdf-field-fill';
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

/** Whether a field is a control: one a person fills, shown, not read-only, nor a password (fields.md "Filling"). */
export const isFillable = (field: PageField): boolean =>
  !field.hidden &&
  !field.readOnly &&
  !field.password &&
  field.type !== 'button' &&
  field.type !== 'signature';

/** Whether the page cannot draw a list's value: none or several chosen in LiveDoc (fields.md "Filling"). */
const undrawnList = (field: PageField, filling: PdfPageFilling): boolean => {
  const held = filling.filled.get(field.name)?.value;
  return (
    field.type === 'list' && held !== undefined && typeof held !== 'string' && held.length !== 1
  );
};

const nameOf = (field: PageField): string => field.label || field.name;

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
  return fields.map((field, at) => {
    if (!isFillable(field)) return null;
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
    const send = (value: Value) => filling.fill(index, field, value, shown);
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
      'data-pdf-field': field.name,
      disabled: !filling.filling,
      onPointerDown: keepPress,
    };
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
            className={`absolute ${PRESSABLE}`}
            style={place}
            onChange={(event) => send(event.target.checked ? field.onValue : 'Off')}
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
            className={`absolute ${PRESSABLE}`}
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
            className={`absolute ${UNTIL_FOCUSED}`}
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
            className={`absolute ${undrawn ? 'bg-(--pdf-paper) text-(--pdf-paper-ink) outline-none focus:ring-2 focus:ring-(--office-focus)' : UNTIL_FOCUSED}`}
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
      default:
        return null;
    }
  });
}
