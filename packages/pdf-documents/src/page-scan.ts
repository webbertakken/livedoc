// Whether a page is a scan (docs/specs/035-pdf-documents/scans.md "Knowing a scanned page"): a picture of a page, with
// no text of its own to select, find or mark until its words are recognised.

/** What the engine reads of a page for recognition. */
export type PageScan = {
  /** One picture covers at least `PDF_SCAN_PICTURE_SHARE` of the page, and no text is drawn visibly on it. */
  readonly scan: boolean;
  /** The page has text, visible or not (another program's recognised words): nothing to recognise. */
  readonly text: boolean;
  /** The covering picture's resolution, in dots an inch, the finer of its two sides; 0 where there is none. */
  readonly dpi: number;
};

export const PageScan = {
  /** Whether the page asks to be recognised: a scan with no text at all. */
  asksRecognition: (scan: PageScan | null): boolean => scan !== null && scan.scan && !scan.text,
} as const;
