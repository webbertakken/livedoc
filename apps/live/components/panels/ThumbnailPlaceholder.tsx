import type { DocumentGlyph } from '@/lib/document-glyph';

// What a document's thumbnail shows with no picture (docs/specs/006-document/document-snapshots.md): nothing in it
// yet, or its picture cannot be had. Its kind's sketch, dashed so it never reads as a preview of something drawn:
// a spreadsheet's grid (docs/specs/029-sheets/spreadsheet.md "In the Explorer"), a PDF's page
// (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"), else the undrawn diagram.
export function ThumbnailPlaceholder({ glyph }: { glyph: DocumentGlyph }) {
  if (glyph === 'spreadsheet') return <BlankSheetIllustration />;
  if (glyph === 'pdf') return <PdfPageIllustration state={null} />;
  if (glyph === 'pdf-protected') return <PdfPageIllustration state="protected" />;
  if (glyph === 'pdf-unreadable') return <PdfPageIllustration state="unreadable" />;
  return <BlankCanvasIllustration />;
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

// A PDF whose first page has not been drawn yet: a page with a folded corner and the letters PDF, in the sketches'
// strokes; never another company's PDF mark. Solid, since the PDF is there: only its picture is not. A protected PDF
// carries a lock and one LiveDoc cannot read a warning triangle on the page's corner, each said in words beneath.
const PDF_STATE_CAPTION = {
  protected: 'Protected',
  unreadable: "Can't be read",
} as const;

function PdfPageIllustration({ state }: { state: 'protected' | 'unreadable' | null }) {
  return (
    <span
      data-thumbnail-glyph="pdf"
      data-pdf-glyph-state={state ?? undefined}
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
        <path d="M21 3h16l7 7v27H21z" />
        <path d="M37 3v7h7" />
        <text
          x="32.5"
          y="29"
          textAnchor="middle"
          fill="currentColor"
          stroke="none"
          fontSize="7.5"
          fontWeight="700"
          fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
        >
          PDF
        </text>
        {state === 'protected' ? (
          <g data-pdf-glyph-mark="lock">
            <path d="M43 28v-3a3.5 3.5 0 0 1 7 0v3" />
            <rect x="41" y="28" width="11" height="9" rx="1.5" fill="currentColor" stroke="none" />
          </g>
        ) : null}
        {state === 'unreadable' ? (
          <path
            data-pdf-glyph-mark="warning"
            d="M46.5 24l6.5 13H40z"
            fill="currentColor"
            stroke="none"
          />
        ) : null}
      </svg>
      <PlaceholderCaption>{state ? PDF_STATE_CAPTION[state] : 'No preview yet'}</PlaceholderCaption>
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
