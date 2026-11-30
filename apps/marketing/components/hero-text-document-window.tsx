// The window a text document scene is drawn in: the office shell its editor wears, kept in step with today's editor
// (docs/specs/034-text-documents/editing-surface.md "Layout, top to bottom", docs/specs/004-interface-design/
// office-shell.md), around a caller-supplied SVG page. No palette, mode switch or zoom controls: a text document's
// canvas chrome is never mounted. No tab strip either: a document of one text document tab hides it
// (docs/specs/034-text-documents/text-document.md). Light and dark follow the appearance, as the editor's shell does.

import type { ReactNode } from 'react';
import {
  lucideAlignLeft,
  lucideBaseline,
  lucideBold,
  lucideChevronDown,
  lucideChevronLeft,
  lucideChevronUp,
  lucideCloudCheck,
  lucideFolderInput,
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
  lucideSettings,
  lucideSpellCheck,
  lucideStar,
  lucideUnderline,
  lucideUndo2,
} from '@livedoc/icons/lucide';
import { BrandMark, lucideGlyph } from '@livedoc/ui';
import { TabAvatar } from './hero-illustration-glyphs';

// The page and the ruler sit in this box, as the scene draws them (hero-text-document-board.tsx).
const PAGE_VIEWBOX = '0 0 600 375';

// The menus, as the menu bar lists them.
const MENUS = ['File', 'Edit', 'View', 'Insert', 'Format', 'Tools', 'Extensions', 'Help'];

const Back = lucideGlyph(lucideChevronLeft, 12);
const Star = lucideGlyph(lucideStar, 11);
const Move = lucideGlyph(lucideFolderInput, 11);
const Saved = lucideGlyph(lucideCloudCheck, 11);
const CommentHistory = lucideGlyph(lucideMessageSquareText, 12);
const Settings = lucideGlyph(lucideSettings, 12);
const Pencil = lucideGlyph(lucidePencil, 10);
const Chevron = lucideGlyph(lucideChevronDown, 8);
const Minus = lucideGlyph(lucideMinus, 9);
const Plus = lucideGlyph(lucidePlus, 9);

// The toolbar's groups, left to right, each a list of glyphs; a group past the window's width folds away, as the
// editor's toolbar folds its tail into More.
const TOOL = 11;
const glyphs = (prims: readonly (typeof lucideBold)[]) => prims.map((p) => lucideGlyph(p, TOOL));
const TOOLS = {
  history: glyphs([
    lucideSearch,
    lucideUndo2,
    lucideRedo2,
    lucidePrinter,
    lucideSpellCheck,
    lucidePaintRoller,
  ]),
  text: glyphs([lucideBold, lucideItalic, lucideUnderline, lucideBaseline, lucideHighlighter]),
  insert: glyphs([lucideLink, lucideMessageSquarePlus, lucideImage]),
  paragraph: glyphs([lucideAlignLeft, lucideListChecks, lucideList, lucideListOrdered]),
} as const;
// Hide the menus, at the toolbar's right end.
const HideMenus = lucideGlyph(lucideChevronUp, TOOL);

function Tools({
  icons,
  className = '',
}: {
  icons: readonly ReturnType<typeof lucideGlyph>[];
  className?: string;
}) {
  return (
    <span className={`flex items-center gap-1.5 ${className}`}>
      {icons.map((Icon, i) => (
        <Icon key={i} aria-hidden />
      ))}
    </span>
  );
}

// A picker on the toolbar: its value and a chevron.
function Picker({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`flex items-center gap-0.5 whitespace-nowrap ${className}`}>
      {children}
      <Chevron aria-hidden />
    </span>
  );
}

const DIVIDER = 'h-3.5 w-px bg-slate-300 dark:bg-slate-600';

export function TextDocumentWindow({
  title,
  format,
  document: page,
  playing,
  veil,
  shared,
  canvasClassName,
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
    <div className="@container/window rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-brand-500/10 dark:border-slate-800 dark:bg-slate-900">
      <div className="relative overflow-hidden rounded-lg border border-slate-100 dark:border-slate-800">
        <div
          key={playing ? 'play' : 'idle'}
          aria-hidden
          className={`pointer-events-none absolute inset-0 z-20 bg-slate-200 dark:bg-slate-950 ${
            veil ?? (playing ? 'hero-fade' : 'hero-fade-out')
          }`}
        />

        {/* The title row: Back and the mark, the name with its format, star, move and the save status over the
            menus; on the right comment history, Settings, the editing mode switch, Share and who else is here. */}
        <div className="flex items-center gap-2 bg-white px-2 pt-1.5 pb-1 text-slate-700 dark:bg-slate-950 dark:text-slate-200">
          <span className="flex items-center text-slate-500 dark:text-slate-400">
            <Back aria-hidden />
            <BrandMark className="h-5 w-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] leading-4">{title}</span>
              <span className="rounded-sm bg-slate-100 px-1 text-[7px] font-medium leading-3 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                .{format}
              </span>
              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Star aria-hidden />
                <Move aria-hidden />
                <Saved aria-hidden />
              </span>
            </div>
            <div className="flex gap-2 text-[9px] leading-4 text-slate-600 dark:text-slate-300">
              {MENUS.map((menu, i) => (
                <span
                  key={menu}
                  className={i > 5 ? 'hidden @min-[560px]/window:inline' : undefined}
                >
                  {menu}
                </span>
              ))}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
            <span className="hidden items-center gap-2.5 @min-[480px]/window:flex">
              <CommentHistory aria-hidden />
              <Settings aria-hidden />
            </span>
            <span className="flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-medium">
              <Pencil aria-hidden />
              Editing
              <Chevron aria-hidden />
            </span>
            <span className="rounded-full bg-sky-700 px-2.5 py-1 text-[9px] font-semibold text-white dark:bg-sky-300 dark:text-slate-900">
              Share
            </span>
            {shared ? <TabAvatar initials="JR" color="#ec4899" last /> : null}
          </div>
        </div>

        {/* The toolbar: a rounded band across the window. */}
        <div className="bg-white px-2 pb-1.5 dark:bg-slate-950">
          <div className="flex h-6 items-center gap-2 overflow-hidden rounded-full bg-slate-100 px-3 text-[9px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Tools icons={TOOLS.history} className="hidden @min-[560px]/window:flex" />
            <span className={`${DIVIDER} hidden @min-[560px]/window:block`} />
            <Picker>100%</Picker>
            <span className={DIVIDER} />
            <Picker>Normal text</Picker>
            <span className={DIVIDER} />
            <Picker className="hidden @min-[480px]/window:flex">Arial</Picker>
            <span className="hidden items-center gap-1 @min-[480px]/window:flex">
              <Minus aria-hidden />
              <span className="rounded-sm border border-slate-300 px-1 dark:border-slate-600">
                <span className="text-optical-centre">11</span>
              </span>
              <Plus aria-hidden />
            </span>
            <span className={DIVIDER} />
            <Tools icons={TOOLS.text} />
            <span className={`${DIVIDER} hidden @min-[640px]/window:block`} />
            <Tools icons={TOOLS.insert} className="hidden @min-[640px]/window:flex" />
            <span className={`${DIVIDER} hidden @min-[720px]/window:block`} />
            <Tools icons={TOOLS.paragraph} className="hidden @min-[720px]/window:flex" />
            <span className="ml-auto">
              <HideMenus aria-hidden />
            </span>
          </div>
        </div>

        {/* The ruler and the page, on the ground the pages scroll on. */}
        <div className={`relative bg-[#f9fbfd] dark:bg-[#020617] ${canvasClassName}`}>
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox={PAGE_VIEWBOX}
            preserveAspectRatio="xMidYMin meet"
          >
            <g key={playing ? 'play' : 'idle'} className={playing ? undefined : 'hero-static'}>
              {page}
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
