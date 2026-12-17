// Whether a font a file embeds may be edited, by its licence flags (docs/specs/035-pdf-documents/editing-text.md
// "Missing glyphs"): the fsType of its program's OS/2 table. Restricted or Preview and Print forbid it unless Editable
// is set too, and Bitmap only always; a program with no OS/2 table (Type 1, bare CFF), or one it cannot read, carries
// no flags and allows it. Pure, and bounded by the bytes.
import { readerOf, sfntTables, SFNT_VERSIONS, u16 } from './font-glyph-count';

const OS2 = 0x4f532f32; // 'OS/2'
/** Where OS/2 keeps fsType. */
const OS2_FS_TYPE = 8;
// fsType's bits (OpenType, OS/2): the usage permissions, and the embedding of bitmaps alone.
const RESTRICTED = 0x0002;
const PREVIEW_AND_PRINT = 0x0004;
const EDITABLE = 0x0008;
const BITMAP_ONLY = 0x0200;

/** Whether the font program's licence flags allow editing with it. */
export function fontEditable(program: Uint8Array): boolean {
  const reader = readerOf(program);
  if (!SFNT_VERSIONS.has(reader.view.byteLength >= 4 ? reader.view.getUint32(0) : 0)) return true;
  const os2 = sfntTables(reader, 0).get(OS2);
  const flags = os2 && os2.length >= OS2_FS_TYPE + 2 ? u16(reader, os2.at + OS2_FS_TYPE) : null;
  if (flags === null) return true;
  if (flags & BITMAP_ONLY) return false;
  return (flags & (RESTRICTED | PREVIEW_AND_PRINT)) === 0 || (flags & EDITABLE) !== 0;
}
