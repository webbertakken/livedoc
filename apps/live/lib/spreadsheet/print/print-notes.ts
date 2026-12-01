// A print's notes (docs/specs/029-sheets/files-and-print.md "Show Notes", D599): after a sheet's cells, on pages of
// their own, the heading "Notes", then each note's cell address in bold and its words wrapped to the printable width,
// a blank line between notes; each page carries the header and footer. Pure; text is measured by `measure`.
import { DocumentFonts } from '@livedoc/document';
import { columnLetters, pageGeometry, PX_PER_POINT, type PrintNote } from '@livedoc/sheets';
import type { LaidOutFace, LaidOutText } from '@livedoc/pdf-documents/laid-out';
import { printFaceOf } from '@/lib/text-document/print/print-faces';
import { bandItems, PRINT_INK, type PrintBandInput } from './print-bands';
import { fitted, type DrawnPage, type PrintMeasure } from './print-page-items';

export const NOTES_HEADING = 'Notes';
/** A note's words, in points. */
export const PRINT_NOTE_PT = 10;
const LINE_HEIGHT_EM = 1.4;

/** One printed line of the notes. */
export type NoteLine = { readonly text: string; readonly bold: boolean };

// Words wrapped greedily to `room` px; a word longer than the line broken where it runs out.
function wrapped(text: string, room: number, width: (text: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (width(joined) <= room) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      let rest = word;
      while (width(rest) > room) {
        const head = fitted(rest, room, width) || [...rest][0]!;
        out.push(head);
        rest = rest.slice(head.length);
      }
      line = rest;
    }
    out.push(line);
  }
  return out;
}

/** The notes' lines at `room` px wide; none without notes. */
export function noteLines(
  notes: readonly PrintNote[],
  room: number,
  measure: (text: string) => number,
): NoteLine[] {
  if (notes.length === 0) return [];
  const blank = { text: '', bold: false };
  const out: NoteLine[] = [{ text: NOTES_HEADING, bold: true }];
  for (const note of notes) {
    out.push(blank, { text: `${columnLetters(note.c)}${note.r + 1}`, bold: true });
    for (const text of wrapped(note.text.trim(), room, measure)) out.push({ text, bold: false });
  }
  return out;
}

/** The lines cut into pages of `perPage`, a page never starting on a blank line. */
export function splitNotePages(lines: readonly NoteLine[], perPage: number): NoteLine[][] {
  const pages: NoteLine[][] = [];
  let page: NoteLine[] = [];
  for (const line of lines) {
    if (page.length === 0 && !line.text && !line.bold) continue;
    page.push(line);
    if (page.length >= Math.max(1, perPage)) {
      pages.push(page);
      page = [];
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

/** A note line's style and size, in px for measuring. */
export function noteStyle(font: string, bold: boolean) {
  return {
    stack: DocumentFonts.stack(font),
    px: PRINT_NOTE_PT * PX_PER_POINT,
    bold,
    italic: false,
  };
}

/** How many note lines a page holds, and how wide they run in px, in the settings. */
export function noteRoom(resolved: PrintBandInput['resolved']): { lines: number; width: number } {
  const { width, height, margins } = pageGeometry(resolved);
  return {
    lines: Math.floor((height - margins.t - margins.b) / (PRINT_NOTE_PT * LINE_HEIGHT_EM)),
    width: (width - margins.l - margins.r) * PX_PER_POINT,
  };
}

/** The notes of a sheet as pages of lines, in the settings. */
export function notePages(
  notes: readonly PrintNote[],
  resolved: PrintBandInput['resolved'],
  font: string,
  measure: PrintMeasure,
): NoteLine[][] {
  const room = noteRoom(resolved);
  const lines = noteLines(notes, room.width, (text) => measure(text, noteStyle(font, false)));
  return splitNotePages(lines, room.lines);
}

/** One page of notes drawn, with its header and footer. */
export function notePageItems(
  input: PrintBandInput & { readonly lines: readonly NoteLine[] },
): DrawnPage {
  const geometry = pageGeometry(input.resolved);
  const faces = new Map<string, LaidOutFace>();
  const faceOf = (stack: string, bold: boolean, italic: boolean) => {
    const face = printFaceOf(stack, bold ? 700 : 400, italic);
    faces.set(face.id, face);
    return face.id;
  };
  const lineH = PRINT_NOTE_PT * LINE_HEIGHT_EM;
  const items: LaidOutText[] = input.lines.flatMap((line, i) => {
    if (!line.text) return [];
    const style = noteStyle(input.font, line.bold);
    return [
      {
        kind: 'text' as const,
        x: geometry.margins.l,
        baseline: geometry.margins.t + i * lineH + PRINT_NOTE_PT,
        width: input.measure(line.text, style) / PX_PER_POINT,
        text: line.text,
        face: faceOf(style.stack, line.bold, false),
        size: PRINT_NOTE_PT,
        colour: PRINT_INK,
      },
    ];
  });
  items.push(...bandItems(input, geometry, faceOf));
  return {
    page: { width: geometry.width, height: geometry.height, items },
    faces: [...faces.values()],
    objects: [],
    objectsAt: items.length,
  };
}
