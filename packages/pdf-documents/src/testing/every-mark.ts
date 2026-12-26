// One mark of every kind, for the tests that hold for all of them (docs/specs/035-pdf-documents/marks.md "In the
// file"), with the pictures and the file they name.
import type { BlobKey } from '@livedoc/document';
import { Mark, type MarkKind } from '../mark';
import type { PageName } from '../page-name';
import { pngOf } from './fixtures';

export const MARKED_AT = Date.UTC(2026, 11, 4);
export const SIGNATURE_KEY = 'c'.repeat(64) as BlobKey;
export const PHOTO_KEY = 'e'.repeat(64) as BlobKey;
const PINNED_KEY = 'f'.repeat(64) as BlobKey;
export const markPictures = new Map<string, Uint8Array>([
  [SIGNATURE_KEY, pngOf(8, 4, [20, 20, 120, 255])],
  [PHOTO_KEY, pngOf(4, 2, [255, 0, 0, 255])],
  [PINNED_KEY, new TextEncoder().encode('notes')],
]);

/** One mark of `kind` on `page`, each drawn where the others are not. */
export function markOf(kind: MarkKind, page: PageName, n: number): Mark | null {
  const base = {
    id: `m-${kind}`,
    page,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: MARKED_AT,
  };
  const y = 720 - n * 40;
  const rect = [72, y - 30, 220, y] as const;
  switch (kind) {
    case 'highlight':
    case 'underline':
    case 'strikeout':
    case 'squiggly':
      return Mark.ofText(kind, {
        ...base,
        quads: [[72, y, 180, y, 72, y - 12, 180, y - 12]],
        text: 'quick',
      });
    case 'drawing':
      return Mark.drawing({ ...base, strokes: [[72, y, 120, y - 20, 160, y]], width: 2 });
    case 'line':
    case 'arrow':
      return Mark.line(kind, { ...base, line: [72, y, 220, y - 20], width: 2 });
    case 'rectangle':
    case 'ellipse':
      return Mark.shape(kind, { ...base, rect, width: 2, fill: '#fdf1a9', turn: 15 });
    case 'area':
      return Mark.area({ ...base, rect });
    case 'polygon':
    case 'cloud':
    case 'polyline':
      return Mark.poly(kind, { ...base, corners: [72, y, 140, y - 30, 220, y], width: 2 });
    case 'text':
      return Mark.text({
        ...base,
        rect,
        words: 'Set in Lora, and 日本語',
        size: 12,
        font: 'lora',
      });
    case 'callout':
      return Mark.callout({
        ...base,
        rect,
        words: 'مرحبا بالعالم',
        size: 12,
        callout: [300, y, 260, y - 10, 220, y - 15],
      });
    case 'stamp':
      return Mark.stamp({ ...base, rect, stamp: 'approved', lines: ['APPROVED'] });
    case 'note':
      return Mark.note({ ...base, rect: [300, y - 20, 320, y] });
    case 'insert':
      return Mark.insert({ ...base, rect: [300, y - 20, 310, y], text: 'inserted' });
    case 'pinned':
      return Mark.pinned({
        ...base,
        rect: [300, y - 20, 320, y],
        file: { key: PINNED_KEY, name: 'notes.txt', size: 5, type: 'text/plain' },
      });
    case 'redaction':
      return Mark.redaction({
        ...base,
        quads: [Mark.quadOf([300, y - 20, 400, y])],
        text: 'quick',
        fill: '#000000',
        overlay: { words: 'Exemption 6', size: 10, colour: '#ffffff', repeat: true, align: 'left' },
      });
  }
}
