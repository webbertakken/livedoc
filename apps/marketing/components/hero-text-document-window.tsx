// The window a text document scene is drawn in (docs/specs/034-text-documents/editing-surface.md "Layout, top to
// bottom"): the office shell with a text document's menus, comment history and toolbar.

import type { ReactNode } from 'react';
import {
  lucideAlignLeft,
  lucideBaseline,
  lucideBold,
  lucideChevronUp,
  lucideHighlighter,
  lucideImage,
  lucideItalic,
  lucideLink,
  lucideList,
  lucideListChecks,
  lucideListOrdered,
  lucideMinus,
  lucidePlus,
  lucideMessageSquarePlus,
  lucideMessageSquareText,
  lucidePaintRoller,
  lucidePencil,
  lucidePrinter,
  lucideRedo2,
  lucideSearch,
  lucideSpellCheck,
  lucideUnderline,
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
const MENUS = ['File', 'Edit', 'View', 'Insert', 'Format', 'Tools', 'Extensions', 'Help'];

const CommentHistory = lucideGlyph(lucideMessageSquareText, 12);
const EDITING = { label: 'Editing', icon: lucideGlyph(lucidePencil, 10) };
const Minus = lucideGlyph(lucideMinus, 9);
const Plus = lucideGlyph(lucidePlus, 9);

// The toolbar's groups, left to right, each a list of glyphs; a group past the window's width folds away, as the
// editor's toolbar folds its tail into More.
const TOOLS = {
  history: officeGlyphs([
    lucideSearch,
    lucideUndo2,
    lucideRedo2,
    lucidePrinter,
    lucideSpellCheck,
    lucidePaintRoller,
  ]),
  text: officeGlyphs([
    lucideBold,
    lucideItalic,
    lucideUnderline,
    lucideBaseline,
    lucideHighlighter,
  ]),
  insert: officeGlyphs([lucideLink, lucideMessageSquarePlus, lucideImage]),
  paragraph: officeGlyphs([lucideAlignLeft, lucideListChecks, lucideList, lucideListOrdered]),
} as const;
// Hide the menus, at the toolbar's right end.
const HideMenus = lucideGlyph(lucideChevronUp, OFFICE_TOOL_SIZE);

// A picker on the toolbar: its value and a chevron.
function Picker({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`flex items-center gap-0.5 whitespace-nowrap ${className}`}>
      <span className="text-optical-centre">{children}</span>
      <OfficeChevron aria-hidden />
    </span>
  );
}

function TextDocumentToolbar() {
  return (
    <>
      <OfficeTools icons={TOOLS.history} className="hidden @min-[560px]/window:flex" />
      <span className={`${OFFICE_DIVIDER} hidden @min-[560px]/window:block`} />
      <Picker>100%</Picker>
      <span className={OFFICE_DIVIDER} />
      <Picker>Normal text</Picker>
      <span className={OFFICE_DIVIDER} />
      <Picker className="hidden @min-[480px]/window:flex">Arial</Picker>
      <span className="hidden items-center gap-1 @min-[480px]/window:flex">
        <Minus aria-hidden />
        <span className="rounded-sm border border-slate-300 px-1 dark:border-slate-600">
          <span className="text-optical-centre">11</span>
        </span>
        <Plus aria-hidden />
      </span>
      <span className={OFFICE_DIVIDER} />
      <OfficeTools icons={TOOLS.text} />
      <span className={`${OFFICE_DIVIDER} hidden @min-[640px]/window:block`} />
      <OfficeTools icons={TOOLS.insert} className="hidden @min-[640px]/window:flex" />
      <span className={`${OFFICE_DIVIDER} hidden @min-[720px]/window:block`} />
      <OfficeTools icons={TOOLS.paragraph} className="hidden @min-[720px]/window:flex" />
      <span className="ml-auto">
        <HideMenus aria-hidden />
      </span>
    </>
  );
}

export function TextDocumentWindow({
  format,
  ...window
}: {
  title: string;
  // The format pill after the name: the file the document is kept as.
  format: 'DOCX' | 'ODT';
  document: ReactNode;
  playing: boolean;
  // The veil's animation (FeatureScene: a first play starts clear, a resting scene has none).
  veil?: string;
  shared: boolean;
  canvasClassName: string;
}) {
  return (
    <OfficeWindow
      {...window}
      format={`.${format}`}
      menus={MENUS}
      mode={EDITING}
      leading={<CommentHistory aria-hidden />}
      toolbar={TextDocumentToolbar}
    />
  );
}
