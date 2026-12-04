'use client';

// A PDF text field, or a dropdown that takes a value of one's own, as a control (docs/specs/035-pdf-documents/
// fields.md "Filling", "Formats and calculations"): typed, then checked as it is left by the field's own keystroke
// function and range, LiveDoc's functions of Acrobat's names; a value taken is sent, a value refused stays in the
// field, outlined, with its reason beside it, and is not sent. A value is also sent once typing rests, where it is
// taken. Escape leaves without the change; Enter accepts a single line.
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  FieldBehaviour,
  PDF_FIELD_IDLE_MS,
  PDF_FIELD_VALUE_MAX_CHARS,
  type PageField,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

// The page's drawing shows through until the control holds the keys.
export const UNTIL_FOCUSED =
  'opacity-0 focus:opacity-100 bg-(--pdf-paper) text-(--pdf-paper-ink) outline-none focus:ring-2 focus:ring-(--office-focus)';
// A value refused: the control stays shown, outlined, until a value it takes is left in it.
const REFUSED =
  'opacity-100 bg-(--pdf-paper) text-(--pdf-paper-ink) outline-2 outline-(--office-error) focus:ring-2 focus:ring-(--office-focus)';

export function PdfFieldText({
  field,
  shown,
  place,
  below,
  cellPx,
  common,
  send,
  leave,
  options,
  remember,
}: {
  field: PageField;
  // The value held now, as typed (its format shapes only the page's drawing).
  shown: string;
  place: CSSProperties;
  // Where the reason for a refused value goes: under the field.
  below: CSSProperties;
  // A comb's box width in CSS pixels: one character a box; 0 for any other field.
  cellPx: number;
  common: Record<string, unknown>;
  send: (value: string) => boolean;
  leave: () => void;
  // A dropdown's options, or a text field's remembered entries, offered as it is typed in.
  options?: readonly string[];
  // Keeps a value typed and left in the field, taken by it (fields.md "Filling": remembered entries).
  remember?: (value: string) => void;
}) {
  // What is typed while the field holds the keys, or a refused value it keeps; null otherwise.
  const [draft, setDraft] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  // The value as the field was entered: Escape gives it back.
  const entered = useRef('');
  const escaping = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();
  const reasonId = useId();
  const rest = () => {
    if (idle.current !== null) clearTimeout(idle.current);
    idle.current = null;
  };
  useEffect(() => rest, []);

  /** The value checked as the field's own functions check a value left: sent where taken, refused otherwise. */
  const commit = (typed: string): boolean => {
    const checked = FieldBehaviour.left(field.behaviour, typed);
    if (!checked.ok) {
      debugLog(`[pdf] field-refused reason=${checked.reason}`);
      setRefusal(checked.message);
      return false;
    }
    setRefusal(null);
    send(checked.value);
    return true;
  };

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
    'aria-invalid': refusal ? true : undefined,
    'aria-describedby': refusal ? reasonId : undefined,
    readOnly: field.readOnly || undefined,
    // A read-only field takes no press and no typing (fields.md "Filling").
    className: `absolute resize-none px-0.5 ${field.readOnly ? 'pointer-events-none' : ''} ${refusal ? REFUSED : UNTIL_FOCUSED}`,
    style: { ...place, ...comb },
    onFocus: () => {
      if (draft !== null || field.readOnly) return;
      entered.current = shown;
      setDraft(shown);
    },
    onChange: (event: { target: { value: string } }) => {
      if (field.readOnly) return;
      const typed = event.target.value;
      setDraft(typed);
      rest();
      // Once typing rests, a value the field takes is sent; one it refuses waits for the field to be left.
      idle.current = setTimeout(() => {
        if (FieldBehaviour.left(field.behaviour, typed).ok) commit(typed);
      }, PDF_FIELD_IDLE_MS);
    },
    onBlur: () => {
      rest();
      if (escaping.current) {
        escaping.current = false;
        setRefusal(null);
        send(entered.current);
        setDraft(null);
        return;
      }
      // A refused value stays in the field; one typed and taken is remembered, where that is asked.
      if (draft === null) return;
      if (!commit(draft)) return;
      if (draft !== entered.current) remember?.(draft);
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
        if (draft === null || FieldBehaviour.left(field.behaviour, draft).ok) leave();
      }
    },
  };
  return (
    <>
      {field.multiline ? (
        <textarea {...props} />
      ) : (
        <input type="text" {...props} list={options ? listId : undefined} />
      )}
      {options ? (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      ) : null}
      {refusal ? (
        <p
          id={reasonId}
          role="alert"
          data-pdf-field-refusal={field.name}
          className="absolute z-10 mt-0.5 rounded-control bg-(--office-dialog) px-1 py-0.5 text-caption whitespace-nowrap text-(--office-error) shadow-sm"
          style={below}
        >
          {refusal}
        </p>
      ) : null}
    </>
  );
}
