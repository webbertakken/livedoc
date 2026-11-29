import type { DocumentGlyph } from '@/lib/document-glyph';

// What a document's thumbnail shows with no picture (docs/specs/006-document/document-snapshots.md): nothing in it
// yet, or its picture cannot be had. Its kind's sketch, dashed so it never reads as a preview of something drawn:
// a spreadsheet's grid (docs/specs/029-sheets/spreadsheet.md "In the Explorer"), else the undrawn diagram.
export function ThumbnailPlaceholder({ glyph }: { glyph: DocumentGlyph }) {
  return glyph === 'spreadsheet' ? <BlankSheetIllustration /> : <BlankCanvasIllustration />;
}

// Container-queried: only where the box is wide enough to hold the words without crowding the sketch (a card, not a
// row).
function PlaceholderCaption({ children }: { children: string }) {
  return (
    <span className="hidden text-supporting text-slate-500 dark:text-slate-400 @min-[140px]:block">
      {children}
    </span>
  );
}

// A spreadsheet with no cells filled (D519): the Kind icon's three by three grid (lucideGrid3x3), widened to the diagram
// sketch's box and dashed like it, its header row and column drawn solid so it reads as a sheet, not a table.
function BlankSheetIllustration() {
  return (
    <span
      data-thumbnail-glyph="spreadsheet"
      className="flex h-full flex-col items-center justify-center gap-2 p-1"
    >
      <svg
        viewBox="0 0 64 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="h-full max-h-20 w-auto text-slate-300 dark:text-slate-600"
      >
        <rect x="6" y="4" width="52" height="32" rx="3" strokeDasharray="3 2.5" />
        <path d="M6 13h52M20 4v32" />
        <path d="M6 24.5h52M39 4v32" strokeDasharray="3 2.5" />
      </svg>
      <PlaceholderCaption>No cells yet</PlaceholderCaption>
    </span>
  );
}

// Placeholder shown when there's no snapshot: three nodes and two
// arrows, the smallest thing that still says "diagram". Scales with the
// box like the offline mark, capped so it stays a modest
// centred sketch in a card. Inlined so the component carries no
// cross-folder icon dependency (it's imported from both app/ and
// components/ surfaces).
function BlankCanvasIllustration() {
  return (
    <span
      data-thumbnail-glyph="diagram"
      className="flex h-full flex-col items-center justify-center gap-2 p-1"
    >
      <svg
        viewBox="0 0 64 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="h-full max-h-20 w-auto text-slate-300 dark:text-slate-600"
      >
        {/* Three nodes and two connectors, dashed: a diagram that hasn't
            been drawn yet rather than a thumbnail of one that has. The
            box is plain (no canvas dot grid) so the caption under it
            stays readable. */}
        <rect x="4" y="14" width="18" height="12" rx="3" strokeDasharray="3 2.5" />
        <rect x="42" y="3" width="18" height="12" rx="3" strokeDasharray="3 2.5" />
        <rect x="42" y="25" width="18" height="12" rx="3" strokeDasharray="3 2.5" />
        <path d="M22 20c8 0 10-11 18-11M22 20c8 0 10 11 18 11" />
        <path d="M37 6.5l3 2.5-3 2.5M37 28.5l3 2.5-3 2.5" />
      </svg>
      <PlaceholderCaption>Nothing drawn yet</PlaceholderCaption>
    </span>
  );
}
