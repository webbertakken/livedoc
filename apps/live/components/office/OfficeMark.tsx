'use client';

// Back, where Google has its Docs icon: the canvas editor's Back (caret and mark, its names, hover card and targets),
// in a pill the title row's height with the office hover fill (docs/specs/004-interface-design/office-shell.md "Title
// row").
import { BrandBack } from '@/components/chrome/lines/BrandBack';
import type { OfficeChrome } from './office-chrome';

const OFFICE_BACK_HIT_AREA =
  'relative flex h-10 shrink-0 items-center gap-2 rounded-full pl-2 pr-2 text-(--office-muted) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function OfficeMark({ back }: { back: OfficeChrome['back'] }) {
  return <BrandBack target={back} hitArea={OFFICE_BACK_HIT_AREA} />;
}
