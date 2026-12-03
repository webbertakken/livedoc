'use client';

// What LiveDoc lays beside a PDF field (docs/specs/035-pdf-documents/fields.md "Formats and calculations"): the
// browser's own date picker for a field whose format is a date alone, the date chosen sent written in that format;
// and, for a field with a script LiveDoc does not understand, a small mark saying it is not run.
import type { CSSProperties, PointerEvent } from 'react';
import { lucideBraces, lucideCalendar } from '@livedoc/icons/lucide';
import { printDate } from '@livedoc/pdf-documents';
import { lucideGlyph, Tooltip } from '@livedoc/ui';

const CalendarGlyph = lucideGlyph(lucideCalendar, 12);
const ScriptGlyph = lucideGlyph(lucideBraces, 10);

/** The words of a field's mark for a script LiveDoc does not run. */
export const SCRIPT_NOT_RUN = 'This field has a custom script, which LiveDoc doesn’t run.';

const keepPress = (event: PointerEvent) => event.stopPropagation();

/** The browser's date picker at a date field's right edge; a date chosen is sent written in `format`. */
export function PdfFieldDatePicker({
  name,
  format,
  place,
  send,
}: {
  // The field's name, as people read it.
  name: string;
  format: string;
  // The picker's place: inside the field's right edge.
  place: CSSProperties;
  send: (value: string) => void;
}) {
  return (
    <span
      className="absolute flex items-center justify-center text-(--pdf-paper-ink)"
      style={place}
      onPointerDown={keepPress}
    >
      <CalendarGlyph aria-hidden />
      <input
        type="date"
        aria-label={`Choose a date for ${name}`}
        data-pdf-field-date={name}
        className="absolute inset-0 cursor-pointer opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        onChange={(event) => {
          const [year, month, day] = event.target.value.split('-').map(Number);
          if (!year || !month || !day) return;
          send(
            printDate(format, { year, month: month - 1, day, hours: 0, minutes: 0, seconds: 0 }),
          );
        }}
      />
    </span>
  );
}

/** A small mark at a field's top right: LiveDoc does not run a script it has. */
export function PdfFieldScriptMark({ name, place }: { name: string; place: CSSProperties }) {
  return (
    <Tooltip label={SCRIPT_NOT_RUN}>
      <span
        role="img"
        tabIndex={0}
        aria-label={`${name}: ${SCRIPT_NOT_RUN}`}
        data-pdf-field-scripted={name}
        className="absolute flex items-center justify-center rounded-control bg-(--office-dialog) text-(--office-muted) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        style={place}
        onPointerDown={keepPress}
      >
        <ScriptGlyph aria-hidden />
      </span>
    </Tooltip>
  );
}
