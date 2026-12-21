// scans.md "Recognising", "What recognition gives", "Errors": a run reads each page asked, keeps each at once, says
// what failed, and stops when cancelled or when its data will not load.
import { describe, expect, it } from 'vitest';
import type { PageBitmap, PageName, RecognisedPage } from '@livedoc/pdf-documents';
import type { Recogniser, RecognitionOutcome } from './pdf-recognition-client';
import { drawingDpi, runRecognition, type RecognitionPage } from './pdf-recognition-run';

const tsvOf = (...words: readonly [string, number][]) =>
  words
    .map(([text, conf], at) => `5\t1\t1\t1\t1\t${at + 1}\t${at * 100}\t0\t90\t40\t${conf}\t${text}`)
    .join('\n');

const page = (index: number, dpi = 300): RecognitionPage => ({
  index,
  name: `p:${index + 10}` as PageName,
  width: 612,
  dpi,
});

function fakes(answers: Record<number, RecognitionOutcome<{ tsv: string }>>, loaded = true) {
  const drawn: [number, number][] = [];
  const written = new Map<PageName, RecognisedPage>();
  const progress: string[] = [];
  let cancelled = false;
  let reading = 0;
  const recogniser: Recogniser = {
    size: 2,
    load: async () =>
      loaded ? { ok: true, bytes: 4_000_000, cached: false } : { ok: false, failure: 'load' },
    recognise: async (picture) => {
      reading = picture.width;
      return answers[picture.height] ?? { ok: false, failure: 'page' };
    },
    stop: () => {},
  };
  return {
    drawn,
    written,
    progress,
    cancel: () => (cancelled = true),
    reading: () => reading,
    deps: {
      engine: {
        drawPage: async (index: number, scale: number) => {
          drawn.push([index, Math.round(scale * 72)]);
          if (index === 3) return null;
          // The page's index is its bitmap's height, so the fake answers by page.
          return {
            width: 612 * scale,
            height: index,
            rgba: new Uint8ClampedArray(4),
            toView: [1, 0, 0, -1, 0, 792],
          } as unknown as PageBitmap;
        },
      },
      recogniser,
      languages: [{ code: 'eng' as const, url: 'https://docs.nu/eng.gz' }],
      onProgress: (done: number, total: number) => progress.push(`${done}/${total}`),
      write: (name: PageName, recognised: RecognisedPage) => {
        written.set(name, recognised);
        return name !== 'p:15';
      },
      onLoaded: () => {},
      isCancelled: () => cancelled,
    },
  };
}

describe('a run of text recognition', () => {
  it('draws each page within the resolutions, keeps its words, and says what failed or held none', async () => {
    const run = fakes({
      0: { ok: true, tsv: tsvOf(['Dear', 95], ['reader', 40]) },
      1: { ok: true, tsv: '' },
      5: { ok: true, tsv: tsvOf(['Refused', 90]) },
    });
    const summary = await runRecognition({
      ...run.deps,
      pages: [page(0, 600), page(1, 100), page(2), page(3), page(5)],
    });
    expect(run.drawn).toEqual([
      [0, 300],
      [1, 150],
      [2, 300],
      [3, 300],
      [5, 300],
    ]);
    expect(run.written.get('p:10')?.words.map((word) => word.text)).toEqual(['Dear', 'reader']);
    expect(run.written.get('p:10')?.dpi).toBe(600);
    expect(summary).toEqual({
      done: 5,
      failed: [3, 4, 6],
      empty: [2],
      lowConfidence: 1,
      ended: 'done',
    });
    expect(run.progress.at(-1)).toBe('5/5');
  });

  it('ends when the data will not load, reading nothing', async () => {
    const run = fakes({}, false);
    const summary = await runRecognition({ ...run.deps, pages: [page(0)] });
    expect(summary.ended).toBe('load');
    expect(run.drawn).toEqual([]);
  });

  it('stops at once when cancelled, keeping what was read', async () => {
    const run = fakes({
      0: { ok: true, tsv: tsvOf(['One', 90]) },
      1: { ok: true, tsv: tsvOf(['Two', 90]) },
    });
    const summary = await runRecognition({
      ...run.deps,
      onProgress: () => run.cancel(),
      pages: [page(0), page(1), page(2), page(4)],
    });
    expect(summary.ended).toBe('cancelled');
    expect(run.written.size).toBeLessThan(4);
  });

  it('ends when memory runs out', async () => {
    const run = fakes({ 0: { ok: false, failure: 'memory' } });
    const summary = await runRecognition({ ...run.deps, pages: [page(0), page(1), page(2)] });
    expect(summary.ended).toBe('memory');
  });

  it('draws a page between the least and the most resolution', () => {
    expect([72, 150, 240, 300, 1200].map(drawingDpi)).toEqual([150, 150, 240, 300, 300]);
  });
});
