// A link of the file's look and lock (docs/specs/035-pdf-documents/objects.md "Links": Its look as read, Locked): its
// border's width and style and its `C`, read as LiveDoc offers them; its Locked flag; and whether the file holds an
// appearance for it, which the page then draws itself.
import { LinkLook, type LinkLineStyle } from '../link-look';
import { LOCKED } from './annotation-entries';
import { colourOf } from './read-marks';
import type { ReaderFile } from './reader-file';

/** EPDFAnnot_GetBorderStyle's answers for a dashed and an underlined border; any other is read as solid. */
const BORDER_DASHED = 2;
const BORDER_UNDERLINE = 5;
/** EPDFAnnot_HasAppearanceStream's normal appearance. */
const APPEARANCE_NORMAL = 0;

/** A link of the file's look, lock and appearance, as a page link carries them. */
export type LinkLookRead = {
  readonly look: LinkLook | null;
  readonly locked: boolean;
  readonly drawn: boolean;
};

export function readLinkLook(file: ReaderFile, annotation: number): LinkLookRead {
  const { p } = file;
  const out = file.alloc(4);
  file.heap.fill(0, out, out + 4);
  const named = p.EPDFAnnot_GetBorderStyle(annotation, out);
  const width = file.runtime.getValue(out, 'float');
  file.free(out);
  const style: LinkLineStyle =
    named === BORDER_DASHED ? 'dashed' : named === BORDER_UNDERLINE ? 'underline' : 'solid';
  return {
    look: LinkLook.ofBorder({ width, style, colour: colourOf(file, annotation) }),
    locked: (p.FPDFAnnot_GetFlags(annotation) & LOCKED) !== 0,
    drawn: Boolean(p.EPDFAnnot_HasAppearanceStream(annotation, APPEARANCE_NORMAL)),
  };
}
