// docs/specs/035-pdf-documents/scans.md "What recognition gives": a scan with no text of its own reads from its
// recognised words; one carrying the file's own invisible text reads as the file has it.
import { describe, expect, it } from 'vitest';
import { RecognisedPage, type PageName } from '@livedoc/pdf-documents';
import { recognisedPlaces, scanReadingOf } from './pdf-scan-reading';

const words = RecognisedPage.of(
  [{ text: 'Scanned', box: [72, 700, 140, 714], confidence: 0.9, line: true }],
  ['eng'],
  150,
)!;

describe('scanReadingOf', () => {
  it('reads the pages waiting, and those whose text is their recognised words', () => {
    const reading = scanReadingOf({
      scans: new Map([
        ['p:3', { scan: true, text: false, dpi: 150 }],
        ['p:4', { scan: true, text: true, dpi: 150 }],
      ]),
      recognised: new Map<PageName, RecognisedPage>([
        ['p:3', words],
        ['p:4', words],
        ['p:5', words],
      ]),
      waiting: ['p:6'],
    });
    expect([...reading.waiting]).toEqual(['p:6']);
    expect([...reading.recognised]).toEqual(['p:3', 'p:5']);
    expect([...recognisedPlaces(reading, ['p:5', 'p:4', 'p:3'])]).toEqual([0, 2]);
  });
});
