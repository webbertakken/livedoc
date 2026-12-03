'use client';

// A PDF page's fields as controls (docs/specs/035-pdf-documents/fields.md "Filling"; "Keyboard and accessibility"): a
// real control over each place a field shows, named for the field, placed through the matrix the page was drawn with.
// The page draws every value itself, so a control shows its value only while it holds the keys; a list the page cannot
// draw (none or several chosen) is LiveDoc's own list over it, in every mode. A text field's value is sent when it is
// left, on Enter, or once typing rests; a tick, a radio button and a choice as they are pressed.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  PDF_FIELD_IDLE_MS,
  PDF_FIELD_VALUE_MAX_CHARS,
  type FieldValue,
  type PageField,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { shownValue } from '@/lib/pdf-document/pdf-field-fill';
import type { PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';
import { linkBox, percentStyle } from './PdfPageLinks';

type Value = FieldValue['value'];

/** The tallest a control's words are, in points: a field's own size where it is smaller. */
const FIELD_TEXT_MAX_PT = 12;
/** A field's words fill this much of a single line's height. */
const FIELD_TEXT_SHARE = 0.7;

// The page's drawing shows through until the control holds the keys.
const UNTIL_FOCUSED =
  'opacity-0 focus:opacity-100 bg-(--pdf-paper) text-(--pdf-paper-ink) outline-none focus:ring-2 focus:ring-(--office-focus)';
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
          <FieldText
            key={at}
            field={field}
            shown={typeof shown === 'string' ? shown : ''}
            place={place}
            cellPx={
              field.comb && field.maxLength > 0
                ? ((box.width / 100) * width * cssPerPoint) / field.maxLength
                : 0
            }
            common={common}
            send={send}
            leave={filling.leave}
          />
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
          <FieldText
            key={at}
            field={field}
            shown={typeof shown === 'string' ? shown : ''}
            place={place}
            cellPx={0}
            common={common}
            send={send}
            leave={filling.leave}
            options={field.options.map((option) => option.label)}
          />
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

/** A text field, or a dropdown that takes a value of one's own: typed, and sent when left or once typing rests. */
function FieldText({
  field,
  shown,
  place,
  cellPx,
  common,
  send,
  leave,
  options,
}: {
  field: PageField;
  shown: string;
  place: CSSProperties;
  // A comb's box width in CSS pixels: one character a box; 0 for any other field.
  cellPx: number;
  common: Record<string, unknown>;
  send: (value: string) => boolean;
  leave: () => void;
  // A dropdown's options, offered as it is typed in.
  options?: readonly string[];
}) {
  // What is typed while the field holds the keys; null while it does not.
  const [draft, setDraft] = useState<string | null>(null);
  // The value as the field was entered: Escape gives it back.
  const entered = useRef('');
  const escaping = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();
  const rest = () => {
    if (idle.current !== null) clearTimeout(idle.current);
    idle.current = null;
  };
  useEffect(() => rest, []);

  const comb: CSSProperties =
    cellPx > 0
      ? {
          fontFamily: 'ui-monospace, monospace',
          letterSpacing: `calc(${cellPx}px - 1ch)`,
          paddingLeft: `calc((${cellPx}px - 1ch) / 2)`,
        }
      : {};
  const props = {
    ...common,
    dir: 'auto',
    value: draft ?? shown,
    maxLength: field.maxLength > 0 ? field.maxLength : PDF_FIELD_VALUE_MAX_CHARS,
    className: `absolute resize-none px-0.5 ${UNTIL_FOCUSED}`,
    style: { ...place, ...comb },
    onFocus: () => {
      entered.current = shown;
      setDraft(shown);
    },
    onChange: (event: { target: { value: string } }) => {
      const typed = event.target.value;
      setDraft(typed);
      rest();
      idle.current = setTimeout(() => send(typed), PDF_FIELD_IDLE_MS);
    },
    onBlur: () => {
      rest();
      if (escaping.current) send(entered.current);
      else if (draft !== null) send(draft);
      escaping.current = false;
      setDraft(null);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        escaping.current = true;
        event.currentTarget.blur();
        leave();
      } else if (event.key === 'Enter' && !field.multiline) {
        event.preventDefault();
        event.currentTarget.blur();
        leave();
      }
    },
  };
  if (field.multiline) return <textarea {...props} />;
  return (
    <>
      <input type="text" {...props} list={options ? listId : undefined} />
      {options ? (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
