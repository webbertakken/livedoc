// What a spreadsheet asks of the web once a formula has read another document with its reader's access (docs/specs/
// 029-sheets/imports.md "What the web is asked"): the same workbook, worked out a second time with every other document
// withheld, as anybody who opens the spreadsheet could. It alone asks the web, for every formula that may fetch, shown
// or not, so no address, nor whether or how many are asked, can tell what the reader read: this workbook never held it.
import type { ImportAsk, ImportAnswer } from '../imports/import-request';
import type { ImportFamily, SharedAsks } from './import-book';
import type { Workbook } from './workbook';

/** The pictures of the web a spreadsheet that reads elsewhere shows at most, all fetched as it opens. 50 to 1,000. */
export const SHARED_PICTURES_MAX = 200;

/** What the shared reading needs of its workbook: its fetching formulas worked out, then what they ask and show. */
export type WebReading = {
  workOut(): void;
  asks(key: string): boolean;
  pictures(max: number): ReadonlySet<string>;
};

export class SharedReading implements SharedAsks {
  /** The workbook without other documents: each change of the spreadsheet is told to it too. */
  readonly wb: Workbook;
  private readonly web: WebReading;
  private workedOut = -1;
  private pictures: ReadonlySet<string> = new Set();
  private picturesKey = '[]';
  // What the reader's workbook was last told of.
  private toldAt = -1;
  private toldPictures = '[]';

  constructor(wb: Workbook, web: WebReading) {
    this.wb = wb;
    this.web = web;
  }

  asks(key: string): boolean {
    this.settle();
    return this.web.asks(key);
  }

  shows(url: string): boolean {
    this.settle();
    return this.pictures.has(url);
  }

  /** The pictures everyone who opens the spreadsheet fetches, shown or not. */
  shown(): string[] {
    this.settle();
    return [...this.pictures];
  }

  /** Whether it was worked out again since the last call, and whether its pictures changed; null for neither. */
  takeChange(): { pictures: boolean } | null {
    this.settle();
    if (this.toldAt === this.workedOut) return null;
    const pictures = this.toldPictures !== this.picturesKey;
    this.toldAt = this.workedOut;
    this.toldPictures = this.picturesKey;
    return { pictures };
  }

  takeAsks(): ImportAsk[] {
    this.settle();
    return this.wb.takeImportAsks();
  }

  land(key: string, answer: ImportAnswer): void {
    this.wb.landImport(key, answer);
  }

  refresh(family: ImportFamily): void {
    this.settle();
    this.wb.refreshImports(family);
  }

  private settle(): void {
    if (this.workedOut === this.wb.version) return;
    this.web.workOut();
    this.workedOut = this.wb.version;
    this.pictures = this.web.pictures(SHARED_PICTURES_MAX);
    this.picturesKey = JSON.stringify([...this.pictures]);
  }
}
