// How each page's scan reads (docs/specs/035-pdf-documents/scans.md "What recognition gives"; accessibility.md "The
// accessible tree"): the pages waiting to be recognised, and those whose text is their recognised words, by name and
// by place, for the accessible tree and Find's results.
import { createContext } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import type { PdfScans } from './usePdfScans';

export type PdfScanReading = {
  /** Scans with no text and nothing recognised. */
  readonly waiting: ReadonlySet<PageName>;
  /** Scans read from their recognised words: they have no text of their own. */
  readonly recognised: ReadonlySet<PageName>;
};

export const NO_SCAN_READING: PdfScanReading = { waiting: new Set(), recognised: new Set() };

export const PdfScanReadingContext = createContext<PdfScanReading>(NO_SCAN_READING);

/** The pages waiting, and those read from recognised words, from what the scans say. */
export function scanReadingOf({ scans, recognised, waiting }: PdfScans): PdfScanReading {
  return {
    waiting: new Set(waiting),
    recognised: new Set([...recognised.keys()].filter((name) => scans.get(name)?.text !== true)),
  };
}

/** The places of the pages read from recognised words, in `names`' order. */
export const recognisedPlaces = (
  reading: PdfScanReading,
  names: readonly PageName[],
): ReadonlySet<number> =>
  new Set(names.flatMap((name, at) => (reading.recognised.has(name) ? [at] : [])));
