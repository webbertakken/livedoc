'use client';

// A field's number in its page's tab order, at its box's top right corner, while Show tab order is on
// (docs/specs/035-pdf-documents/building-fields.md "Tab order and calculation order"). The Fields panel says the
// order to a screen reader; the number is the eye's.
export function PdfTabNumber({ number }: { number: number | null }) {
  if (number === null) return null;
  return (
    <span
      aria-hidden="true"
      data-pdf-tab-number={number}
      className="pointer-events-none absolute -top-2 -right-2 min-w-4 rounded-full bg-(--office-ink) px-1 text-center text-glyph text-(--office-ground) tabular-nums"
    >
      {number}
    </span>
  );
}
