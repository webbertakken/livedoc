// The window an office kind's scene is drawn in (docs/specs/019-marketing/marketing-site.md "Feature scenes"): the
// office shell its editor wears, kept in step with today's editor (docs/specs/004-interface-design/office-shell.md):
// the title row over the kind's own toolbar, around a caller-supplied SVG scene. No palette, mode switch or zoom
// controls: an office kind's canvas chrome is never mounted. No tab strip either: a document of one such tab hides it.
// Light and dark follow the appearance, as the shell does. Each kind's window is a file of its own beside this one.

import type { ComponentType, ReactNode } from 'react';
import {
  lucideChevronDown,
  lucideChevronLeft,
  lucideCloudCheck,
  lucideFolderInput,
  lucideSettings,
  lucideShare2,
  lucideStar,
  type lucideBold,
} from '@livedoc/icons/lucide';
import { BrandMark, lucideGlyph } from '@livedoc/ui';
import { TabAvatar } from './hero-illustration-glyphs';

// The scene sits in this box, as its board draws it: 16 by 10, the canvas's own proportion.
const SCENE_VIEWBOX = '0 0 600 375';

export type OfficeGlyph = ReturnType<typeof lucideGlyph>;

const Back = lucideGlyph(lucideChevronLeft, 12);
const Star = lucideGlyph(lucideStar, 11);
const Move = lucideGlyph(lucideFolderInput, 11);
const Saved = lucideGlyph(lucideCloudCheck, 11);
const Settings = lucideGlyph(lucideSettings, 12);
const Share = lucideGlyph(lucideShare2, 11);
export const OfficeChevron = lucideGlyph(lucideChevronDown, 8);

/** The toolbar's glyphs, at its size. */
export const OFFICE_TOOL_SIZE = 11;
export const officeGlyphs = (prims: readonly (typeof lucideBold)[]): readonly OfficeGlyph[] =>
  prims.map((prim) => lucideGlyph(prim, OFFICE_TOOL_SIZE));

/** The rule between two of the toolbar's groups. */
export const OFFICE_DIVIDER = 'h-3.5 w-px shrink-0 bg-slate-300 dark:bg-slate-600';

/** A group of the toolbar's glyphs. */
export function OfficeTools({
  icons,
  className = '',
}: {
  icons: readonly OfficeGlyph[];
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

export function OfficeWindow({
  title,
  format,
  menus,
  mode,
  leading = null,
  toolbar: Toolbar,
  document: scene,
  playing,
  veil,
  shared,
  canvasClassName,
}: {
  title: string;
  /** The format pill after the name: the file the document is kept as. */
  format: string;
  /** The menu bar's menus; the last two give way in a narrow window. */
  menus: readonly string[];
  /** The editing mode its person is in. */
  mode: { label: string; icon: OfficeGlyph };
  /** What stands before Settings on the right: the text document's comment history. */
  leading?: ReactNode;
  /** What stands on the toolbar's band, its groups left to right. */
  toolbar: ComponentType;
  document: ReactNode;
  playing: boolean;
  /** The veil's animation (FeatureScene: a first play starts clear, a resting scene has none). */
  veil?: string;
  shared: boolean;
  canvasClassName: string;
}) {
  const ModeIcon = mode.icon;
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
            menus; on the right Settings, the editing mode switch, Share and who else is here. */}
        <div className="flex items-center gap-2 bg-white px-2 pt-1.5 pb-1 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <span className="flex items-center text-slate-500 dark:text-slate-400">
            <Back aria-hidden />
            <BrandMark className="h-5 w-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] leading-4">{title}</span>
              <span className="rounded-sm border border-slate-200 px-1 text-[7px] leading-3 text-slate-600 dark:border-slate-700 dark:text-slate-300">
                {format}
              </span>
              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Star aria-hidden />
                <Move aria-hidden />
                <Saved aria-hidden />
              </span>
            </div>
            <div className="flex gap-2 text-[9px] leading-4 text-slate-600 dark:text-slate-300">
              {menus.map((menu, i) => (
                <span
                  key={menu}
                  className={
                    i >= menus.length - 2 ? 'hidden @min-[560px]/window:inline' : undefined
                  }
                >
                  {menu}
                </span>
              ))}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
            <span className="hidden items-center gap-2.5 @min-[480px]/window:flex">
              {leading}
              <Settings aria-hidden />
            </span>
            <span className="flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-medium">
              <ModeIcon aria-hidden />
              <span className="text-optical-centre">{mode.label}</span>
              <OfficeChevron aria-hidden />
            </span>
            {/* Pressed while the document is shared, as the shell's own Share is (share-button.md). */}
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full ${
                shared ? 'bg-sky-700 text-white dark:bg-[#38bdf8] dark:text-[#082f49]' : ''
              }`}
            >
              <Share aria-hidden />
            </span>
            {shared ? <TabAvatar initials="JR" color="#ec4899" last /> : null}
          </div>
        </div>

        {/* The toolbar: a rounded band across the window. */}
        <div className="bg-white px-2 pb-1.5 dark:bg-slate-900">
          <div className="flex h-6 items-center gap-2 overflow-hidden rounded-full bg-slate-100 px-3 text-[9px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Toolbar />
          </div>
        </div>

        {/* The scene, on the ground the pages scroll on. */}
        <div className={`relative bg-slate-100 dark:bg-slate-950 ${canvasClassName}`}>
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox={SCENE_VIEWBOX}
            preserveAspectRatio="xMidYMin meet"
          >
            <g key={playing ? 'play' : 'idle'} className={playing ? undefined : 'hero-static'}>
              {scene}
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
