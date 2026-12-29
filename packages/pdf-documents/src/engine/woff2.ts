// A WOFF2 file as the sfnt it wraps (docs/specs/035-pdf-documents/marks.md "Words in every script"): the mark faces
// are served as WOFF2, their tables one Brotli stream and their outlines transformed, and a PDF embeds the plain
// TrueType. Runs where a browser, a Worker or Node does: not every browser decompresses Brotli, so the decompressor is
// JavaScript, loaded with the first face read. Only what LiveDoc's faces hold is read: one font, TrueType outlines.
import { styledByWeight } from './face-style';
import { Sfnt, TRUETYPE, type SfntTables } from './sfnt';
import { glyphsOfTransformed, NotWoff2, type MissingBox } from './woff2-glyf';

export { NotWoff2 };

/** The four bytes a WOFF2 file starts with: `wOF2`. */
const WOFF2 = 0x774f4632;
const HEADER_BYTES = 48;

/** The tags the directory names by their number (WOFF2 §5.2); `ARBITRARY_TAG` writes the tag out instead. */
const KNOWN_TAGS = (
  'cmap,head,hhea,hmtx,maxp,name,OS/2,post,cvt ,fpgm,glyf,loca,prep,CFF ,VORG,EBDT,EBLC,gasp,hdmx,kern,LTSH,PCLT,' +
  'VDMX,vhea,vmtx,BASE,GDEF,GPOS,GSUB,EBSC,JSTF,MATH,CBDT,CBLC,COLR,CPAL,SVG ,sbix,acnt,avar,bdat,bloc,bsln,cvar,' +
  'fdsc,feat,fmtx,fvar,gvar,hsty,just,lcar,mort,morx,opbd,prop,trak,Zapf,Silf,Glat,Gloc,Feat,Sill'
).split(',');
const ARBITRARY_TAG = 63;

type Entry = { readonly tag: string; readonly length: number; readonly transformed: boolean };

/** The table directory: what the decompressed stream holds, in its order, and where the stream starts. */
function directory(woff2: Uint8Array): { entries: readonly Entry[]; end: number } {
  const count = new DataView(woff2.buffer, woff2.byteOffset).getUint16(12);
  let at = HEADER_BYTES;
  const byte = () => {
    if (at >= woff2.length) throw new NotWoff2('the table directory is cut short');
    return woff2[at++]!;
  };
  /** A UIntBase128: seven bits a byte, the high bit saying another follows. */
  const length = () => {
    let value = 0;
    for (let n = 0; n < 5; n += 1) {
      const next = byte();
      value = value * 128 + (next & 0x7f);
      if (next < 0x80) return value;
    }
    throw new NotWoff2('a table length runs on');
  };
  const entries = Array.from({ length: count }, (): Entry => {
    const flags = byte();
    const index = flags & 0x3f;
    const tag =
      index === ARBITRARY_TAG
        ? String.fromCharCode(byte(), byte(), byte(), byte())
        : KNOWN_TAGS[index]!;
    const version = flags >> 6;
    // The outlines' tables are transformed at version 0 and plain at 3; every other table the other way about.
    const outlines = tag === 'glyf' || tag === 'loca';
    const transformed = version !== (outlines ? 3 : 0);
    if (transformed && !(outlines && version === 0))
      throw new NotWoff2(`the ${tag} table has a transform LiveDoc does not read`);
    const plain = length();
    return { tag, transformed, length: transformed ? length() : plain };
  });
  return { entries, end: at };
}

async function decompressed(stream: Uint8Array, size: number): Promise<Uint8Array> {
  const { decompress } = await import('brotli/decompress');
  let bytes: Uint8Array;
  try {
    bytes = decompress(stream, size);
  } catch (error) {
    throw new NotWoff2('the tables do not decompress', { cause: error });
  }
  if (bytes.length !== size) throw new NotWoff2('the tables are not the size the directory says');
  return bytes;
}

/**
 * The box `.notdef` is to draw. Fontsource 6 cuts its faces with `.notdef` left empty, and a character a face lacks
 * would show as nothing: the box stands within that glyph's advance, as tall as the capitals. None without metrics.
 */
function missingBox(tables: ReadonlyMap<string, Uint8Array>): MissingBox | null {
  const [head, hmtx, os2] = ['head', 'hmtx', 'OS/2'].map((tag) => {
    const bytes = tables.get(tag);
    return bytes && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  });
  if (!head || !hmtx || !os2 || os2.getUint16(0) < 2) return null;
  const advance = hmtx.getUint16(0);
  const stroke = Math.round(head.getUint16(18) * 0.05);
  const left = Math.round(advance * 0.15);
  const right = advance - left;
  return right - left > stroke * 2 ? { left, right, top: os2.getInt16(88), stroke } : null;
}

/** A WOFF2 file's tables, each as the sfnt holds it. */
export async function woff2Tables(woff2: Uint8Array<ArrayBuffer>): Promise<SfntTables> {
  const data = new DataView(woff2.buffer, woff2.byteOffset, woff2.byteLength);
  if (woff2.byteLength < HEADER_BYTES || data.getUint32(0) !== WOFF2)
    throw new NotWoff2('not a WOFF2 file');
  if (data.getUint32(4) !== TRUETYPE) throw new NotWoff2('not one font of TrueType outlines');
  const { entries, end } = directory(woff2);
  const bytes = await decompressed(
    woff2.subarray(end, end + data.getUint32(20)),
    entries.reduce((sum, entry) => sum + entry.length, 0),
  );
  const tables = new Map<string, Uint8Array>();
  let at = 0;
  for (const { tag, length } of entries) {
    tables.set(tag, bytes.subarray(at, at + length));
    at += length;
  }
  if (entries.some((entry) => entry.tag === 'glyf' && entry.transformed)) {
    const { glyf, loca } = glyphsOfTransformed(tables.get('glyf')!, missingBox(tables));
    tables.set('glyf', glyf).set('loca', loca);
  }
  return styledByWeight(tables);
}

/** A WOFF2 file as the TrueType font it wraps. */
export async function sfntOfWoff2(
  woff2: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  return Sfnt.build(await woff2Tables(woff2));
}
