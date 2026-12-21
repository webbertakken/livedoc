// scans.md "What recognition gives": a scanned page's text is its recognised words; a page with its own keeps it.
import { describe, expect, it } from 'vitest';
import { PageText, RecognisedPage, type PageName } from '@livedoc/pdf-documents';
import { withRecognisedText } from './pdf-recognised-text';

const words = RecognisedPage.of(
  [{ text: 'Scanned', box: [72, 700, 120, 712], confidence: 0.9, line: true }],
  ['eng'],
  300,
)!;
const own = PageText.of([0x41], [0, 0, 1, 1]);
const engine = {
  pageText: async (index: number) => (index === 1 ? own : index === 0 ? PageText.of([], []) : null),
};
const pages: { name: PageName }[] = [{ name: 'p:3' }, { name: 'p:4' }];

describe('the text read with recognised words', () => {
  it('reads a scanned page as its words, and a page with its own text as the file has it', async () => {
    const reading = withRecognisedText(
      engine,
      pages,
      new Map([
        ['p:3', words],
        ['p:4', words],
      ]),
    );
    expect((await reading.pageText(0))?.text).toBe('Scanned');
    expect(await reading.pageText(1)).toBe(own);
    expect(await reading.pageText(5)).toBeNull();
  });

  it('is the engine itself while nothing is recognised', () => {
    expect(withRecognisedText(engine, pages, new Map())).toBe(engine);
  });
});
