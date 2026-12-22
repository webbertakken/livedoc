// @vitest-environment jsdom
// docs/specs/035-pdf-documents/accessibility.md "The accessible tree": a page near view reads its text as paragraphs,
// the same text Copy gives, visually hidden; a page far from view is an empty region; the build is logged.
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageText, type PageTags } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageTexts } from '@/lib/pdf-document/pdf-page-texts';
import { PdfScanReadingContext } from '@/lib/pdf-document/pdf-scan-reading';
import { PdfPageReading, pageRegionName, scanWaitingSentence } from './PdfPageReading';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// One line of characters 6 wide and 8 tall, each line 40 points below the last, joined by the reader's own breaks.
function lines(...texts: string[]): PageText {
  const codes: number[] = [];
  const boxes: number[] = [];
  texts.forEach((text, at) => {
    const y = 700 - at * 40;
    let x = 100;
    for (const character of text) {
      codes.push(character.codePointAt(0)!);
      boxes.push(x, y, x + 6, y + 8);
      x += 6;
    }
    if (at < texts.length - 1) {
      codes.push(13, 10);
      boxes.push(x, y, x, y, x, y, x, y);
    }
  });
  return PageText.of(codes, boxes);
}

const textsOf = (page: PageText | null, tags: PageTags | null = null): PdfPageTexts => ({
  read: vi.fn(async () => page),
  tags: vi.fn(async () => tags),
});

// "One landmark a page": named by its number of the count, with the file's own label where it gives one.
describe('pageRegionName', () => {
  it('names a page by its number, and its label where the file gives one', () => {
    expect(pageRegionName(2, 14, null)).toBe('Page 3 of 14');
    expect(pageRegionName(2, 14, 'iii')).toBe('Page 3 of 14 (iii)');
  });
});

describe('a page’s reading order', () => {
  it('reads a page near view as paragraphs, hidden from sight, and logs the build', async () => {
    const texts = textsOf(lines('Heading', 'A paragraph.'));
    const view = render(<PdfPageReading index={2} texts={texts} wanted />);
    await act(async () => {});
    const paragraphs = [...view.container.querySelectorAll('p')].map((p) => p.textContent);
    expect(paragraphs).toEqual(['Heading', 'A paragraph.']);
    expect(view.container.firstElementChild!.className).toContain('sr-only');
    expect(texts.read).toHaveBeenCalledWith(2);
    expect(debugLog).toHaveBeenCalledWith('[pdf] tree source=geometry page=3 nodes=2 tags=absent');
  });

  // "Text whose font maps no characters is announced as unreadable text once per run, never as garbage."
  it('says text whose font maps no characters as unreadable text, once a run, and logs that it did', async () => {
    const mapped = lines('Pay by Friday');
    // "by" was drawn in a font that maps no characters: what the reader hands over there is a guess.
    const page = { ...mapped, unmapped: [4, 5] };
    const view = render(<PdfPageReading index={0} texts={textsOf(page)} wanted />);
    await act(async () => {});
    expect(view.container.querySelector('p')!.textContent).toBe('Pay unreadable text Friday');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] tree source=geometry page=1 nodes=1 tags=absent unreadable=true',
    );
  });

  it('holds nothing for a page far from view, and lets it go when the page leaves', async () => {
    const texts = textsOf(lines('Heading'));
    const view = render(<PdfPageReading index={0} texts={texts} wanted={false} />);
    await act(async () => {});
    expect(texts.read).not.toHaveBeenCalled();
    expect(view.container.innerHTML).toBe('');
    view.rerender(<PdfPageReading index={0} texts={texts} wanted />);
    await act(async () => {});
    expect(view.container.querySelectorAll('p')).toHaveLength(1);
    view.rerender(<PdfPageReading index={0} texts={texts} wanted={false} />);
    expect(view.container.innerHTML).toBe('');
  });

  it('says a page with no text has none to read', async () => {
    const view = render(<PdfPageReading index={0} texts={textsOf(null)} wanted />);
    await act(async () => {});
    expect(view.container.innerHTML).toBe('');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tree source=none page=1 nodes=0 tags=absent');
  });

  it('shows nothing of a read that lands after the page left view', async () => {
    let land: (page: PageText) => void = () => {};
    const texts: PdfPageTexts = {
      read: () => new Promise((resolve) => (land = resolve)),
      tags: async () => null,
    };
    const view = render(<PdfPageReading index={0} texts={texts} wanted />);
    view.rerender(<PdfPageReading index={0} texts={texts} wanted={false} />);
    await act(async () => land(lines('Late')));
    expect(view.container.innerHTML).toBe('');
  });

  it('reads nothing while the pages have no text source', () => {
    const view = render(<PdfPageReading index={0} texts={null} wanted />);
    expect(view.container.innerHTML).toBe('');
  });

  it('reads a page its tags cover from its tags, and logs the build', async () => {
    const page = PageText.of([72, 105], [0, 700, 6, 708, 6, 700, 12, 708], { marked: [0, 0] });
    const tags = {
      elements: [{ type: 'H1', alt: '', actual: '', lang: '', kids: [0] }],
      cut: false,
    };
    const texts = textsOf(page, tags);
    const view = render(<PdfPageReading index={1} texts={texts} wanted />);
    await act(async () => {});
    expect(view.getByRole('heading', { level: 1 }).textContent).toBe('Hi');
    expect(view.container.querySelectorAll('p')).toHaveLength(0);
    expect(view.container.firstElementChild!.className).toContain('sr-only');
    expect(texts.tags).toHaveBeenCalledWith(1);
    expect(debugLog).toHaveBeenCalledWith('[pdf] tree source=tags page=2 nodes=2 tags=used');
  });

  it('reads a page its tags do not wholly cover from geometry, and says why', async () => {
    const page = PageText.of([72, 105], [0, 700, 6, 708, 6, 700, 12, 708], { marked: [0, -1] });
    const tags = {
      elements: [{ type: 'H1', alt: '', actual: '', lang: '', kids: [0] }],
      cut: false,
    };
    const view = render(<PdfPageReading index={0} texts={textsOf(page, tags)} wanted />);
    await act(async () => {});
    expect(view.container.querySelector('p')!.textContent).toBe('Hi');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tree source=geometry page=1 nodes=1 tags=partial');
  });
});

// accessibility.md "The accessible tree": a scanned page's words read in a group named for them; a scan waiting to be
// recognised says so, reading nothing.
describe('a scanned page’s reading', () => {
  const scanned = (texts: PdfPageTexts, waiting: boolean) =>
    render(
      <PdfScanReadingContext.Provider
        value={{
          waiting: new Set(waiting ? ['p:3' as const] : []),
          recognised: new Set(waiting ? [] : ['p:3' as const]),
        }}
      >
        <PdfPageReading index={0} name="p:3" texts={texts} wanted />
      </PdfScanReadingContext.Provider>,
    );

  it('reads recognised words in a group named for them', async () => {
    const texts = textsOf(lines('Scanned words'));
    scanned(texts, false);
    await act(async () => {});
    expect(screen.getByRole('group', { name: 'Recognised text' }).textContent).toBe(
      'Scanned words',
    );
    expect(texts.tags).toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] tree source=recognised page=1 nodes=1 tags=absent',
    );
  });

  it('says a scan waiting to be recognised, reading nothing', async () => {
    const texts = textsOf(null);
    const view = scanned(texts, true);
    await act(async () => {});
    expect(view.container.textContent).toBe(scanWaitingSentence(0));
    expect(scanWaitingSentence(2)).toBe(
      'Page 3, a scanned page with no text. Recognise text to read it.',
    );
    expect(texts.read).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] tree source=none page=1 nodes=1 tags=absent');
  });
});
