// The faces a text box's characters are set in where the file's own font has no glyph for them
// (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"). Each face file is fetched once, only when a
// character its subset covers needs it, and read for the characters it holds; one that does not load is remembered,
// logged, and its characters looked for further on. What a face holds is read from its own character map, so the
// browser, the room and the command line answer each character alike. A face is loaded into a file as the reader's
// font: whole where pages are only drawn, cut to the glyphs used where the file is written.
import type { PdfEngineLog } from '../engine-contract';
import { PDF_FONT_SUBSET_MAX_BYTES } from '../limits';
import type { BoxFaceStep } from '../box-faces';
import type { ReaderFile } from './reader-file';
import { Sfnt, type SfntTables } from './sfnt';
import { subsetFace } from './subset-face';
import type { MarkFaceSource } from './typesetter';
import { woff2Tables } from './woff2';

/** FPDF_FONT_TRUETYPE. */
const FONT_TRUETYPE = 2;

/** A face file read: its tables, and the glyph of each character it holds. */
type ReadFace = { readonly tables: SfntTables; readonly characters: ReadonlyMap<number, number> };

/** A character's answer: the step and file that hold it, a file to load before it can be answered, or none. */
export type FaceAnswer =
  { readonly step: BoxFaceStep; readonly file: string } | { readonly wanted: string } | null;

export class BoxFaceRack {
  private readonly faces = new Map<string, ReadFace>();
  private readonly failures = new Set<string>();
  private readonly subsets = new Map<string, Uint8Array>();

  private readonly source: MarkFaceSource | null;
  private readonly log: PdfEngineLog;

  constructor(source: MarkFaceSource | null, log: PdfEngineLog = () => {}) {
    this.source = source;
    this.log = log;
  }

  /** The faces that did not load, by file. */
  get failed(): ReadonlySet<string> {
    return this.failures;
  }

  /** The first face of the steps that holds `code`, or the first file to load before that can be said. */
  answer(steps: readonly BoxFaceStep[], code: number): FaceAnswer {
    for (const step of steps)
      for (const { file, within } of step.files) {
        if (this.failures.has(file)) continue;
        if (!within.some(([first, last]) => code >= first && code <= last)) continue;
        const face = this.faces.get(file);
        if (!face) return { wanted: file };
        if (face.characters.has(code)) return { step, file };
      }
    return null;
  }

  /** Reads each face file not read yet; one that does not load is left out and logged, never thrown. */
  async load(files: Iterable<string>): Promise<void> {
    const wanted = [...new Set(files)].filter(
      (file) => !this.faces.has(file) && !this.failures.has(file),
    );
    await Promise.all(
      wanted.map(async (file) => {
        try {
          if (!this.source) throw new Error('no faces');
          const tables = await woff2Tables(await this.source(file));
          this.faces.set(file, { tables, characters: Sfnt.characters(tables) });
        } catch {
          this.failures.add(file);
          this.log(`[pdf] faces-failed face=${file}`);
        }
      }),
    );
  }

  /**
   * Leaves out each face whose subset of `used` passes `most` bytes, as a face that did not load (editing-text.md
   * "Missing glyphs": what is added is subset), so a bake that needs it refuses by name.
   */
  refuseOversized(
    used: ReadonlyMap<string, ReadonlySet<number>>,
    most = PDF_FONT_SUBSET_MAX_BYTES,
  ): void {
    for (const [file, codes] of used) {
      const bytes = this.subsetOf(file, codes);
      if (!bytes || bytes.length <= most) continue;
      this.failures.add(file);
      this.log(`[pdf] font-subset-refused face=${file} bytes=${bytes.length}`);
    }
  }

  /** A read face cut to the glyphs of `used`, with a character map of them alone, made once; null where unread. */
  private subsetOf(file: string, used: ReadonlySet<number>): Uint8Array | null {
    const key = `${file}:${[...used].sort((a, b) => a - b).join(',')}`;
    const held = this.subsets.get(key);
    if (held) return held;
    const face = this.faces.get(file);
    if (!face) return null;
    const bytes = subsetFace(
      face.tables,
      [...used].flatMap((code) => face.characters.get(code) ?? []),
      new Map(
        [...used].flatMap((code) => {
          const glyph = face.characters.get(code);
          return glyph === undefined ? [] : [[code, glyph] as const];
        }),
      ),
    );
    this.subsets.set(key, bytes);
    return bytes;
  }

  /** The glyph a read face draws a character with; undefined where it was not read or holds none. */
  glyphOf(file: string, code: number): number | undefined {
    return this.faces.get(file)?.characters.get(code);
  }

  /**
   * The reader's font of a face in `reader`'s file, loaded the first time it is asked: whole, or with `used`, cut to
   * the glyphs of those characters with a character map of them alone. 0 where the face was not read or not taken.
   */
  fontOf(reader: ReaderFile, file: string, used?: ReadonlySet<number>): number {
    const held = reader.boxFonts.get(file);
    if (held !== undefined) return held;
    const face = this.faces.get(file);
    let font = 0;
    if (face) {
      const bytes = used ? this.subsetOf(file, used)! : Sfnt.build(face.tables);
      font = loadFont(reader, bytes);
      if (used && font) {
        const glyphs = new Set([...used].flatMap((code) => face.characters.get(code) ?? []));
        this.log(`[pdf] font-subset bytes=${bytes.length} glyphs=${glyphs.size}`);
      }
    }
    reader.boxFonts.set(file, font);
    return font;
  }
}

/** A TrueType face loaded into the file as a composite font, its codes its glyphs; 0 where the reader refuses it. */
function loadFont(reader: ReaderFile, bytes: Uint8Array): number {
  const at = reader.alloc(bytes.length);
  try {
    reader.heap.set(bytes, at);
    return reader.p.FPDFText_LoadFont(reader.doc, at, bytes.length, FONT_TRUETYPE, true);
  } finally {
    reader.free(at);
  }
}
