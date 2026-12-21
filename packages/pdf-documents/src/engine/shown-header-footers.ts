// The header and footer sets and the watermarks drawn into the pages (docs/specs/035-pdf-documents/document-tools.md
// "A set", "A watermark"), by every reader that draws them, and the faces their characters are set in, read before
// they are shown, in the same rack as the text boxes' (editing-text.md "Missing glyphs"). Another program's, where
// taken out, are found in the file first ("Another program's headers and footers").
import type { PdfEngineLog } from '../engine-contract';
import { HEADER_FOOTER_OTHERS, type ShownHeaderFooter } from '../header-footer';
import { WATERMARK_OTHERS, type ShownWatermark } from '../watermark';
import { BACKGROUND_OTHERS, type ShownBackground } from '../background';
import type { ArtifactKind } from './artifact-sections';
import type { PageArtifacts } from './artifacts-file';
import type { BoxFaceRack } from './box-face-rack';
import type { PaginationAsked } from './drawn-header-footers';
import type { PdfReader } from './reader';

/** What is shown of one kind: its sets standing and the ids of the file's own hidden, another program's included. */
type Kind<T> = { readonly shown: readonly T[]; readonly hidden: readonly string[] };

const NONE: PaginationAsked = {
  sets: [],
  watermarks: [],
  hidden: new Set(),
  othersHidden: new Set(),
  others: new Map(),
  sources: new Map(),
  backgrounds: [],
};

export class ShownHeaderFooters {
  readonly #reader: PdfReader;
  readonly #faces: BoxFaceRack;
  readonly #log: PdfEngineLog;
  readonly #artifacts: () => Promise<PageArtifacts | null>;
  #sets: Kind<ShownHeaderFooter> = { shown: [], hidden: [] };
  #watermarks: Kind<ShownWatermark> = { shown: [], hidden: [] };
  #backgrounds: Kind<ShownBackground> = { shown: [], hidden: [] };
  // The pictures and PDFs the backgrounds draw, as last handed in, kept apart from the watermarks'.
  #backgroundSources: ReadonlyMap<string, Uint8Array> = new Map();
  #asked: PaginationAsked = NONE;
  // The pictures and PDFs the watermarks draw, as last handed in.
  #sources: ReadonlyMap<string, Uint8Array> = new Map();
  // The last asked to be shown, settled: each waits on the one before.
  #settled: Promise<unknown> = Promise.resolve();

  constructor(
    reader: PdfReader,
    faces: BoxFaceRack,
    log: PdfEngineLog,
    artifacts: () => Promise<PageArtifacts | null>,
  ) {
    this.#reader = reader;
    this.#artifacts = artifacts;
    this.#faces = faces;
    this.#log = log;
  }

  /** Has another reader of the file, a drawing copy's, draw the same. */
  drawnBy(drawer: PdfReader): void {
    drawer.showHeaderFooters(this.#asked);
  }

  /** Drops what is shown, as another file opens. */
  forget(): void {
    this.#sets = { shown: [], hidden: [] };
    this.#watermarks = { shown: [], hidden: [] };
    this.#sources = new Map();
    this.#backgrounds = { shown: [], hidden: [] };
    this.#backgroundSources = new Map();
    this.#asked = NONE;
  }

  /** Shows `sets` and hides the file's own `hidden`, on the reader and on `copy`'s, in the order asked. */
  show(
    sets: readonly ShownHeaderFooter[],
    hidden: readonly string[],
    copy: () => PdfReader | null | undefined,
  ): Promise<void> {
    return this.#show(() => {
      this.#sets = { shown: [...sets], hidden: [...hidden] };
    }, copy);
  }

  /**
   * Shows `watermarks` and hides the file's own `hidden`, as `show` does the sets, drawing the pictures and PDFs
   * of `sources`; none handed keeps those handed last.
   */
  showWatermarks(
    watermarks: readonly ShownWatermark[],
    hidden: readonly string[],
    copy: () => PdfReader | null | undefined,
    sources?: ReadonlyMap<string, Uint8Array>,
  ): Promise<void> {
    return this.#show(() => {
      this.#watermarks = { shown: [...watermarks], hidden: [...hidden] };
      if (sources) this.#sources = sources;
    }, copy);
  }

  /** Shows `backgrounds` and hides the file's own `hidden`, as `showWatermarks` does the watermarks. */
  showBackgrounds(
    backgrounds: readonly ShownBackground[],
    hidden: readonly string[],
    copy: () => PdfReader | null | undefined,
    sources?: ReadonlyMap<string, Uint8Array>,
  ): Promise<void> {
    return this.#show(() => {
      this.#backgrounds = { shown: [...backgrounds], hidden: [...hidden] };
      if (sources) this.#backgroundSources = sources;
    }, copy);
  }

  #show(take: () => void, copy: () => PdfReader | null | undefined): Promise<void> {
    const shown = this.#settled.then(async () => {
      take();
      const sets = this.#sets.shown;
      const watermarks = this.#watermarks.shown;
      for (let wanted = this.#reader.headerFooterFacesWanted(sets, watermarks); wanted.size > 0;) {
        // A face that does not load is remembered by the rack and asked no more.
        await this.#faces.load(wanted);
        wanted = this.#reader.headerFooterFacesWanted(sets, watermarks);
      }
      const othersHidden = new Set<ArtifactKind>([
        ...(this.#sets.hidden.includes(HEADER_FOOTER_OTHERS) ? (['header'] as const) : []),
        ...(this.#watermarks.hidden.includes(WATERMARK_OTHERS) ? (['watermark'] as const) : []),
        ...(this.#backgrounds.hidden.includes(BACKGROUND_OTHERS) ? (['background'] as const) : []),
      ]);
      const others = othersHidden.size > 0 ? ((await this.#artifacts()) ?? new Map()) : new Map();
      const hidden = new Set(
        [...this.#sets.hidden, ...this.#watermarks.hidden, ...this.#backgrounds.hidden].filter(
          (id) =>
            id !== HEADER_FOOTER_OTHERS && id !== WATERMARK_OTHERS && id !== BACKGROUND_OTHERS,
        ),
      );
      const backgrounds = this.#backgrounds.shown;
      const sources = new Map([...this.#sources, ...this.#backgroundSources]);
      this.#asked = { sets, watermarks, backgrounds, hidden, othersHidden, others, sources };
      this.#reader.showHeaderFooters(this.#asked);
      copy()?.showHeaderFooters(this.#asked);
      this.#log(
        `[pdf] header-footers-shown sets=${sets.length} watermarks=${watermarks.length} backgrounds=${backgrounds.length} hidden=${hidden.size + othersHidden.size}`,
      );
    });
    this.#settled = shown.catch(() => undefined);
    return shown;
  }
}
