// A page's background drawn into it (docs/specs/035-pdf-documents/document-tools.md "A background"): behind everything,
// a colour a filled rectangle over the page as shown, a picture or a page drawn from its sheet as a watermark's, each
// in marked content `/Artifact` of `/Subtype /Background` naming it, at its opacity. Nothing is written here: closing
// the page drops it.
import { Background, type ShownBackground } from '../background';
import type { HeaderFooterPage } from '../header-footer';
import type { PageFrame } from '../page-frame';
import { WatermarkSheet } from '../watermark-sheet';
import { marked, type HeldArtifact } from './drawn-text-edits';
import type { ReaderFile } from './reader-file';
import { sheetOf, type HeldSheet } from './watermark-sheets';

/** A colour background as a page draws it: the box it fills, its colour and opacity, and its marked content. */
export type HeldFill = {
  readonly fill: readonly [number, number, number, number];
  readonly colour: string;
  /** From 0 to 1. */
  readonly opacity: number;
  readonly artifact: HeldArtifact;
};

// FPDF_FILLMODE_WINDING.
const FILL_WINDING = 2;

/** What the backgrounds standing on the page numbered `at` draw on a page framed `frame`, behind everything. */
export function backgroundsOn(
  file: ReaderFile,
  backgrounds: readonly ShownBackground[],
  at: HeaderFooterPage,
  frame: PageFrame,
): (HeldSheet | HeldFill)[] {
  return backgrounds
    .filter(({ set }) => Background.standsOn(set, at))
    .flatMap(({ id, set }): (HeldSheet | HeldFill)[] => {
      const artifact = { subtype: 'Background', set: id } as const;
      const sheeted = Background.sheetOf(set);
      if (!sheeted) {
        const colour = 'colour' in set ? set.colour : '#ffffff';
        return [{ fill: frame.box, colour, opacity: set.opacity / 100, artifact }];
      }
      const sheet = sheetOf(file, sheeted);
      if (!sheet) return [];
      const matrix = WatermarkSheet.placed(sheeted, frame, sheet.size);
      return [{ sheet, matrix, artifact, behind: true }];
    });
}

/** Draws a colour background into the loaded page `page`, behind what is there from `behindFrom` on. */
export function drawFill(
  file: ReaderFile,
  page: number,
  held: HeldFill,
  behindFrom: number,
): number {
  const { p } = file;
  const [left, bottom, right, top] = held.fill;
  const path = p.FPDFPageObj_CreateNewRect(left, bottom, right - left, top - bottom);
  if (!path) return behindFrom;
  const value = Number.parseInt(held.colour.slice(1), 16);
  const alpha = Math.round(held.opacity * 255);
  p.FPDFPageObj_SetFillColor(path, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff, alpha);
  p.FPDFPath_SetDrawMode(path, FILL_WINDING, false);
  marked(file, path, held.artifact);
  return p.FPDFPage_InsertObjectAtIndex(page, path, behindFrom) ? behindFrom + 1 : behindFrom;
}
