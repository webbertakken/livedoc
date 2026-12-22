// Shared parts for the PDFs category's card art (pdf.tsx, pdf-more.tsx): a page as the PDF surface shows it, its print
// set in a serif so it never reads as a text document, and the ink of what LiveDoc draws on it. White paper in light;
// in dark, the page as Dark pages mirrors it (docs/specs/035-pdf-documents/dark-pages.md "The recolouring").

import type { ReactNode } from 'react';
import { SERIF } from './page-kit';
import { TextLines } from './mode-parts';

const PAPER = 'fill-white stroke-slate-200 dark:fill-[#1f1f1f] dark:stroke-slate-700';
/** The file's own ink, and its softer greys. */
export const PRINT = 'fill-[#1a1a1a] dark:fill-[#e3e3e3]';
export const PRINT_SOFT = 'fill-[#555555] dark:fill-[#b0b0b0]';
export const PRINT_RULE = 'stroke-[#1a1a1a] dark:stroke-[#e3e3e3]';
const PRINT_BAR = 'fill-[#d4d4d4] dark:fill-[#4a4a4a]';
/** A highlight, a fillable field and a text box in hand, as pdf-document.css has them. */
export const HIGHLIGHT = 'fill-[#fde68a] dark:fill-[#694300]';
export const FIELD = 'fill-[#dbeafe] stroke-[#2563eb] dark:fill-[#313d4d] dark:stroke-[#4283ff]';
export const IN_HAND = 'stroke-[#2563eb] dark:stroke-[#4283ff]';

/** A page, its top at `y`; `h` may run past the stage's foot, as a page scrolls. */
export function Sheet({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <rect
      className={PAPER}
      x={x}
      y={y}
      width={w}
      height={h}
      strokeWidth="0.6"
      fill="#fff"
      stroke="#e2e8f0"
    />
  );
}

/** A line of the file's print. `w` holds it to a width, where something is drawn against its words. */
export function Print({
  x,
  y,
  children,
  size = 5.4,
  weight,
  w,
  className = PRINT,
}: {
  x: number;
  y: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  w?: number;
  className?: string;
}) {
  return (
    <text
      className={className}
      x={x}
      y={y}
      fontFamily={SERIF}
      fontSize={size}
      fontWeight={weight}
      textLength={w}
      lengthAdjust="spacingAndGlyphs"
      fill="#1a1a1a"
    >
      {children}
    </text>
  );
}

/** Print too small to read, as bars: `widths` are fractions of `w`, one a line. */
export function PrintLines(lines: {
  x: number;
  y: number;
  w: number;
  widths: readonly number[];
  gap?: number;
  h?: number;
}) {
  return <TextLines gap={4.6} h={1.7} {...lines} className={PRINT_BAR} />;
}

/** A person's name as they sign it, drawn from its left end on the line at `y`. */
export const signaturePath = (x: number, y: number): string =>
  `M${x} ${y - 13}c-4-3.4-9.4-.6-7.4 3.4s8 3.4 6 7.4-9.4 3.4-9.4 0c4-1.4 10.8-6 13.4-6s-2.6 6 0 6 3.4-6 5.4-6 0 6 2 6 2.6-6 4.6-6 0 6 2 6 3.4-16 6.8-14.8-5.4 16.2-3.4 16.2 3.4-6.8 6-6-1.4 6 1.4 6 5.4-2.6 9.4-6.8`;
