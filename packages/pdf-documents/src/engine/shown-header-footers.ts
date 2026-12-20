// The header and footer sets drawn into the pages (docs/specs/035-pdf-documents/document-tools.md "A set"), by every
// reader that draws them, and the faces their characters are set in, read before the sets are shown, in the same rack
// as the text boxes' (editing-text.md "Missing glyphs").
import type { PdfEngineLog } from '../engine-contract';
import type { ShownHeaderFooter } from '../header-footer';
import type { BoxFaceRack } from './box-face-rack';
import type { PdfReader } from './reader';

export class ShownHeaderFooters {
  readonly #reader: PdfReader;
  readonly #faces: BoxFaceRack;
  readonly #log: PdfEngineLog;
  #sets: readonly ShownHeaderFooter[] = [];
  #hidden: ReadonlySet<string> = new Set();
  // The last sets asked to be shown, settled: each waits on the one before.
  #settled: Promise<unknown> = Promise.resolve();

  constructor(reader: PdfReader, faces: BoxFaceRack, log: PdfEngineLog) {
    this.#reader = reader;
    this.#faces = faces;
    this.#log = log;
  }

  /** Has another reader of the file, a drawing copy's, draw the same sets. */
  drawnBy(drawer: PdfReader): void {
    drawer.showHeaderFooters(this.#sets, this.#hidden);
  }

  /** Drops the sets, as another file opens. */
  forget(): void {
    this.#sets = [];
    this.#hidden = new Set();
  }

  /** Shows `sets` and hides the file's own `hidden`, on the reader and on `copy`'s, in the order asked. */
  show(
    sets: readonly ShownHeaderFooter[],
    hidden: readonly string[],
    copy: () => PdfReader | null | undefined,
  ): Promise<void> {
    const shown = this.#settled.then(async () => {
      for (let wanted = this.#reader.headerFooterFacesWanted(sets); wanted.size > 0;) {
        // A face that does not load is remembered by the rack and asked no more.
        await this.#faces.load(wanted);
        wanted = this.#reader.headerFooterFacesWanted(sets);
      }
      this.#sets = [...sets];
      this.#hidden = new Set(hidden);
      this.#reader.showHeaderFooters(this.#sets, this.#hidden);
      copy()?.showHeaderFooters(this.#sets, this.#hidden);
      this.#log(`[pdf] header-footers-shown sets=${sets.length} hidden=${this.#hidden.size}`);
    });
    this.#settled = shown.catch(() => undefined);
    return shown;
  }
}
