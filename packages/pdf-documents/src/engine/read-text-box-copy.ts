// A text box of the file's own as it stands, for a copy (docs/specs/035-pdf-documents/editing-text.md "Boxes as
// objects": A box of the file's own): laid out as its edit has it, with each look its words are in, read from the
// page. What a copy makes of it is text-box-copy.ts.
import { BoxText } from '../box-text';
import type { TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import { ShapeLook } from '../shape-look';
import type { CopiedLook } from '../text-box-copy';
import { TextLook } from '../text-look';
import { lookFonts } from './box-characters';
import { textLookOf } from './drawn-text-edits';
import type { ReaderFile } from './reader-file';

// Text drawn as its outline alone: its colour is the outline's (ISO 32000-2, 9.3.6).
const OUTLINE_ONLY = 1;

/** Each look the words of `edit`'s box are in, by its fragment's index in the page; null where one is not there. */
export function readCopiedLooks(
  file: ReaderFile,
  edit: TextBoxEdit,
  { sizes }: Pick<TextBoxLaidOut, 'sizes'>,
): ReadonlyMap<number, CopiedLook> | null {
  return file.withPage(edit.page, (page) => {
    const { p } = file;
    const fontOf = lookFonts(file, page);
    const matrix = file.alloc(24);
    try {
      const looks = new Map<number, CopiedLook>();
      for (const look of new Set(BoxText.looks(edit.text))) {
        const font = fontOf(look);
        const drawn = textLookOf(file, p.FPDFPage_GetObject(page, look), matrix);
        const size = sizes[look];
        if (!font || !drawn || size === undefined) return null;
        const [red = 0, green = 0, blue = 0] =
          (drawn.mode === OUTLINE_ONLY ? drawn.stroke : drawn.fill) ?? [];
        // A font with no descriptor answers -1: no flag is set.
        const flags = Math.max(p.FPDFFont_GetFlags(font.font), 0);
        looks.set(look, {
          font: font.name,
          face: TextLook.faceOf(font.name.family, flags),
          size,
          colour: ShapeLook.hex(red, green, blue),
        });
      }
      return looks;
    } finally {
      file.free(matrix);
    }
  });
}
