// A workbook's imports (docs/specs/029-sheets/imports.md "Fetching"): each distinct import's answer, the formula
// cells reading it, and what is still to be asked of the page. Only an editor's engine keeps one; elsewhere the
// imports read their refusal. Allowing, an answer arriving and the hourly refresh name the cells to work out again.
// IMPORTRANGE reads LiveDoc, not the web (formulas.md "Other workbooks"): it asks whatever the web's access, the api
// saying whether the two spreadsheets are connected, and its answers are asked again every minute, not hourly.
import {
  importKey,
  type ImportAccess,
  type ImportAnswer,
  type ImportAsk,
  type ImportRequest,
} from '../imports/import-request';
import type { CellNo } from './cell-numbers';

/** Which imports a refresh asks again: the web's (hourly) or IMPORTRANGE's (every minute). */
export type ImportFamily = 'web' | 'ranges';

function familyOf(request: ImportRequest): ImportFamily {
  return request.kind === 'range' ? 'ranges' : 'web';
}

/** What a formula reads of an import: its answer, `pending` until it arrives, `blocked` until access is allowed,
 * `offline` while the spreadsheet is saved only in this browser, `elsewhere` when only what the reader read of another
 * document leads to it (imports.md "What the web is asked"). */
export type ImportRead = ImportAnswer | 'pending' | 'blocked' | 'offline' | 'elsewhere';

/** Whether a picture may be fetched, or why not, as ImportRead says it. */
export type ImageAccess = ImportAccess | 'elsewhere';

/** What everyone who opens the spreadsheet asks of the web alike (shared-reading.ts). */
export type SharedAsks = { asks(key: string): boolean; shows(url: string): boolean };

// The key the cells that only ask for access are noted under: never an import's (those are JSON arrays).
const ACCESS_KEY = 'access';

export class ImportBook {
  private access: ImportAccess;
  // False where nothing fetches the web (the api reading a source for IMPORTRANGE): web imports read as with no book.
  private readonly fetchesWeb: boolean;
  private readonly answers = new Map<string, ImportAnswer>();
  private readonly requests = new Map<string, ImportRequest>();
  private readonly readers = new Map<string, Set<CellNo>>();
  private readonly keysOf = new Map<CellNo, Set<string>>();
  // Asked of the page and not yet answered, so never asked twice at once.
  private readonly asked = new Set<string>();
  // Cells typed again since they last read an import: their next read asks afresh.
  private readonly retypedCells = new Set<CellNo>();
  private asks: ImportAsk[] = [];
  // The web imports answered `elsewhere`, by key: asked by everyone after all, their readers read again.
  private readonly refused = new Set<string>();
  // The pictures each cell shows, by its number.
  private readonly pictures = new Map<CellNo, string[]>();

  constructor(access: ImportAccess, fetchesWeb = true) {
    this.access = access;
    this.fetchesWeb = fetchesWeb;
  }

  /** Whether the web is fetched here, now. */
  fetches(): boolean {
    return this.fetchesWeb && this.access === 'allowed';
  }

  /** A book of the same access holding the web's answers and asks so far, so the shared reading asks nothing twice. */
  forSharedReading(): ImportBook {
    const book = new ImportBook(this.access, this.fetchesWeb);
    for (const [key, request] of this.requests) {
      if (familyOf(request) !== 'web') continue;
      const answer = this.answers.get(key);
      if (answer) book.answers.set(key, answer);
      if (this.asked.has(key)) book.asked.add(key);
      if (answer || this.asked.has(key)) book.requests.set(key, request);
    }
    return book;
  }

  /** An import as `reader` reads it, the read noted; a first read asks the page for it. A web import is asked by the
   * shared reading alone once there is one: here it is only read. */
  read(request: ImportRequest, reader: CellNo, shared: SharedAsks | null): ImportRead | null {
    if (!this.fetchesWeb && request.kind !== 'range') return null;
    const key = importKey(request);
    this.note(key, reader);
    if (this.access === 'offline') return 'offline';
    if (this.access === 'blocked' && request.kind !== 'range') return 'blocked';
    if (shared && request.kind !== 'range') {
      this.retypedCells.delete(reader);
      if (!shared.asks(key)) {
        this.refused.add(key);
        return 'elsewhere';
      }
      this.requests.set(key, request);
      return this.answers.get(key) ?? 'pending';
    }
    this.requests.set(key, request);
    const answer = this.answers.get(key);
    if (this.retypedCells.delete(reader)) this.ask(key, true);
    if (answer) return answer;
    this.ask(key, false);
    return 'pending';
  }

  /** Whether `reader` may show the picture at `url`, the read noted so allowing works it out again; nothing is asked
   * (IMAGE's page fetches). */
  imageAccess(url: string, reader: CellNo, shared: SharedAsks | null): ImageAccess | null {
    if (!this.fetchesWeb) return null;
    this.note(ACCESS_KEY, reader);
    if (this.access !== 'allowed') return this.access;
    if (shared) return shared.shows(url) ? 'allowed' : 'elsewhere';
    const held = this.pictures.get(reader);
    if (held) held.push(url);
    else this.pictures.set(reader, [url]);
    return 'allowed';
  }

  /** Whether an import is asked, or was since the last refresh. */
  has(key: string): boolean {
    return this.requests.has(key);
  }

  /** The pictures the cells show, each once, at most `max`. */
  shownPictures(max: number): ReadonlySet<string> {
    const out = new Set<string>();
    for (const urls of this.pictures.values())
      for (const url of urls) {
        if (out.size >= max) return out;
        out.add(url);
      }
    return out;
  }

  /** The cells to read again as what everyone asks changed: those refused an import it now asks for, and, where the
   * pictures it shows changed too, those showing one. */
  sharedChanged(shared: SharedAsks, pictures: boolean): CellNo[] {
    const out: CellNo[] = pictures ? [...(this.readers.get(ACCESS_KEY) ?? [])] : [];
    for (const key of this.refused)
      if (shared.asks(key)) {
        this.refused.delete(key);
        out.push(...(this.readers.get(key) ?? []));
      }
    return out;
  }

  /** The web's answers everyone's reading no longer asks for are let go; the cells that read one. */
  keepShared(shared: SharedAsks): CellNo[] {
    const out: CellNo[] = [];
    for (const [key, request] of [...this.requests]) {
      if (familyOf(request) !== 'web' || shared.asks(key)) continue;
      this.requests.delete(key);
      this.answers.delete(key);
      out.push(...(this.readers.get(key) ?? []));
    }
    return out;
  }

  private note(key: string, reader: CellNo): void {
    let set = this.readers.get(key);
    if (!set) this.readers.set(key, (set = new Set()));
    set.add(reader);
    let keys = this.keysOf.get(reader);
    if (!keys) this.keysOf.set(reader, (keys = new Set()));
    keys.add(key);
  }

  private ask(key: string, fresh: boolean): void {
    if (this.asked.has(key)) return;
    this.asked.add(key);
    this.asks.push({ key, request: this.requests.get(key)!, fresh });
  }

  /** A formula is worked out afresh: what it read before is no longer its. */
  dropReader(no: CellNo): void {
    this.pictures.delete(no);
    const keys = this.keysOf.get(no);
    if (!keys) return;
    for (const key of keys) this.readers.get(key)?.delete(no);
    this.keysOf.delete(no);
  }

  /** Cells were typed again: an import one read before is asked afresh when it reads one again (Google's). */
  retyped(nos: readonly CellNo[]): void {
    for (const no of nos)
      if (this.keysOf.has(no)) {
        this.retypedCells.add(no);
        this.dropReader(no);
      }
  }

  /** The page's answer to an ask; the cells reading it when it differs from what they read. */
  land(key: string, answer: ImportAnswer): CellNo[] {
    this.asked.delete(key);
    const before = this.answers.get(key);
    if (before && JSON.stringify(before) === JSON.stringify(answer)) return [];
    this.answers.set(key, answer);
    return [...(this.readers.get(key) ?? [])];
  }

  /** Access allowed for the spreadsheet, for good: every cell reading an import, the first time. */
  allow(): CellNo[] {
    if (this.access === 'allowed') return [];
    this.access = 'allowed';
    return [...this.keysOf.keys()];
  }

  /** The spreadsheet was synced to LiveDoc: its imports wait for Allow Access now, unless it is already allowed. */
  online(allowed: boolean): CellNo[] {
    if (this.access !== 'offline') return [];
    this.access = allowed ? 'allowed' : 'blocked';
    return [...this.keysOf.keys()];
  }

  /** A family's time is up: each of its imports still read is asked again; its answers no formula reads are let go. */
  refresh(family: ImportFamily): void {
    if (this.access === 'offline') return;
    for (const key of [...this.answers.keys()]) {
      if (familyOf(this.requests.get(key)!) !== family) continue;
      if ((this.readers.get(key)?.size ?? 0) > 0) this.ask(key, false);
      else {
        this.answers.delete(key);
        this.requests.delete(key);
        this.readers.delete(key);
      }
    }
  }

  /** Cell numbers start afresh (the workbook restarted): readers are noted again as formulas are worked out. */
  renumbered(): void {
    this.readers.clear();
    this.keysOf.clear();
    this.retypedCells.clear();
    this.refused.clear();
    this.pictures.clear();
  }

  /** What to ask of the page since the last call. */
  takeAsks(): ImportAsk[] {
    const out = this.asks;
    this.asks = [];
    return out;
  }
}
