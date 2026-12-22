// The window a PDF scene is drawn in (docs/specs/035-pdf-documents/reading-surface.md "Layout, top to bottom"): the
// office shell with a PDF's menus and Reviewing's toolbar. The rail, the Thumbnails panel and the page bar stand on
// the pages' ground, so the scene draws them (hero-pdf-board.tsx).

import type { ReactNode } from 'react';
import {
  lucideCheck,
  lucideHand,
  lucideHighlighter,
  lucideMessageSquarePlus,
  lucideMousePointer2,
  lucidePencilLine,
  lucidePrinter,
  lucideRedo2,
  lucideSearch,
  lucideShapes,
  lucideSignature,
  lucideStamp,
  lucideType,
  lucideUndo2,
} from '@livedoc/icons/lucide';
import { lucideGlyph } from '@livedoc/ui';
import {
  OFFICE_DIVIDER,
  OFFICE_TOOL_SIZE,
  OfficeChevron,
  officeGlyphs,
  OfficeTools,
  OfficeWindow,
} from './hero-office-window';

// The menus, as the menu bar lists them.
const MENUS = ['File', 'Edit', 'View', 'Insert', 'Format', 'Pages', 'Tools', 'Help'];

const REVIEWING = { label: 'Reviewing', icon: lucideGlyph(lucideHighlighter, 10) };

// The toolbar's groups in Reviewing, left to right; the last fold away in a narrow window, as the editor's do.
const HISTORY = officeGlyphs([lucideUndo2, lucideRedo2]);
const FILE = officeGlyphs([lucidePrinter, lucideSearch]);
const Select = lucideGlyph(lucideMousePointer2, OFFICE_TOOL_SIZE);
const Hand = lucideGlyph(lucideHand, OFFICE_TOOL_SIZE);
const Comment = lucideGlyph(lucideMessageSquarePlus, OFFICE_TOOL_SIZE);
// Each holds others behind its chevron: Highlight, Text, Drawing, Shape, then Stamp, Fill mark and Sign.
const MARKS = officeGlyphs([lucideHighlighter, lucideType, lucidePencilLine, lucideShapes]);
const MORE_MARKS = officeGlyphs([lucideStamp, lucideCheck, lucideSignature]);

function SplitTools({ icons, className = 'flex' }: { icons: typeof MARKS; className?: string }) {
  return (
    <span className={`items-center gap-2 ${className}`}>
      {icons.map((Icon, i) => (
        <span key={i} className="flex items-center gap-1">
          <Icon aria-hidden />
          <OfficeChevron aria-hidden />
        </span>
      ))}
    </span>
  );
}

function PdfToolbar() {
  return (
    <>
      <OfficeTools icons={HISTORY} />
      <span className={OFFICE_DIVIDER} />
      <OfficeTools icons={FILE} className="hidden @min-[480px]/window:flex" />
      <span className={`${OFFICE_DIVIDER} hidden @min-[480px]/window:block`} />
      <span className="flex items-center gap-1.5">
        {/* Select is the tool in hand. */}
        <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100">
          <Select aria-hidden />
        </span>
        <Hand aria-hidden />
      </span>
      <span className={OFFICE_DIVIDER} />
      <Comment aria-hidden />
      <span className={OFFICE_DIVIDER} />
      <SplitTools icons={MARKS} />
      <SplitTools icons={MORE_MARKS} className="hidden @min-[560px]/window:flex" />
    </>
  );
}

export function PdfDocumentWindow(window: {
  title: string;
  document: ReactNode;
  playing: boolean;
  // The veil's animation (FeatureScene: a first play starts clear, a resting scene has none).
  veil?: string;
  shared: boolean;
  canvasClassName: string;
}) {
  return (
    <OfficeWindow {...window} format="PDF" menus={MENUS} mode={REVIEWING} toolbar={PdfToolbar} />
  );
}
