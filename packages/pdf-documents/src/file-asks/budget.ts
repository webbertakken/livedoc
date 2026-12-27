// What is counted while a file's asks are, and the ceilings that end the count (docs/specs/035-pdf-documents/
// performance.md "What a file asks for"): the count itself never works more than a file within them would ask.

/** What a file may ask for, each a ceiling. */
export type PdfAskedOf =
  /** Objects, and leaves of its trees of pages and fields as they are walked. */
  | 'objects'
  | 'pages'
  /** Bytes its streams unpack to. */
  | 'unpacked'
  /** Bytes of content drawn, each form as often as it is drawn: of one page, and of all. */
  | 'page-content'
  | 'file-content'
  /** The work of drawing one page. */
  | 'drawing';

export type PdfAskCeilings = Readonly<Record<PdfAskedOf, number>>;

/** Thrown inside the count alone: a ceiling was passed. */
export class AsksTooMuch extends Error {
  readonly what: PdfAskedOf;
  readonly found: number;
  constructor(what: PdfAskedOf, found: number) {
    super(`asks too much: ${what}`);
    this.name = 'AsksTooMuch';
    this.what = what;
    this.found = found;
  }
}

export class AskBudget {
  readonly ceilings: PdfAskCeilings;
  private unpacked = 0;
  private read = 0;
  private readonly mostRead: number;

  constructor(ceilings: PdfAskCeilings, fileBytes: number) {
    this.ceilings = ceilings;
    this.mostRead = READ_TIMES * fileBytes + ceilings.unpacked;
  }

  hold(what: PdfAskedOf, found: number): void {
    if (found > this.ceilings[what]) throw new AsksTooMuch(what, found);
  }

  /** `bytes` more came out of a stream. */
  unpack(bytes: number): void {
    this.unpacked += bytes;
    this.hold('unpacked', this.unpacked);
  }

  get unpackedBytes(): number {
    return this.unpacked;
  }

  /** `bytes` more were stepped over: objects written over one another make one byte read many times. */
  step(bytes: number): void {
    this.read += bytes;
    if (this.read > this.mostRead) throw new AsksTooMuch('objects', this.read);
  }
}

/** How often the count may read each byte of a file, all told. */
const READ_TIMES = 8;
