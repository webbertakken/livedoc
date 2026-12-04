// @vitest-environment jsdom
// docs/specs/034-text-documents/page-layout.md "Line numbers" (Drawn): each page draws its lines' numbers in its left
// margin, each ending where the layout put it and as high as its line; hidden from assistive technology.
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { TextDocumentPaper, TextDocumentSheets, sheetsFrame } from './TextDocumentSheets';

describe('TextDocumentSheets', () => {
  it("draws each page's line numbers in its margin, ending 0.25 in before the text", () => {
    const pages = [
      {
        width: 816,
        height: 1056,
        lines: [
          { top: 96, height: 20, right: 72, number: 1 },
          { top: 116, height: 20, right: 72, number: 2 },
        ],
      },
      { width: 816, height: 1056 },
    ];
    const { container } = render(<TextDocumentSheets pages={pages} />);
    const numbers = [...container.querySelectorAll<HTMLElement>('[data-line-number]')];
    expect(numbers.map((n) => n.textContent)).toEqual(['1', '2']);
    expect(numbers[1]!.style.top).toBe('116px');
    expect(numbers[1]!.style.height).toBe('20px');
    expect(numbers[1]!.style.right).toBe(`${816 - 72}px`);
    expect(numbers[0]!.closest('[data-page-sheet]')?.getAttribute('data-page-sheet')).toBe('1');
    expect(numbers[0]!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(sheetsFrame(pages)).toEqual({ width: 816, height: 2 * 1056 + 12 });
  });
});

// docs/specs/034-text-documents/page-layout.md "Watermark" (drawn): centred on every page, behind the writing, hidden.
describe('TextDocumentSheets watermark', () => {
  it('draws the watermark on every page, turned, at its transparency, Auto stretched across its box', () => {
    const look = {
      kind: 'text' as const,
      text: 'DRAFT',
      width: 560,
      height: 180,
      fontSize: 180,
      fit: true,
      family: 'Arial, sans-serif',
      bold: true,
      italic: false,
      colour: '#c0c0c0',
      opacity: 0.5,
      rotate: -45,
    };
    const pages = [
      { width: 816, height: 1056 },
      { width: 816, height: 1056 },
    ];
    const { container } = render(<TextDocumentPaper pages={pages} shadow watermark={look} />);
    const marks = [...container.querySelectorAll<SVGElement>('[data-watermark]')];
    expect(marks).toHaveLength(2);
    expect(marks[0]!.style.transform).toBe('translate(-50%, -50%) rotate(-45deg)');
    expect(marks[0]!.style.opacity).toBe('0.5');
    const text = marks[0]!.querySelector('text')!;
    expect(text.textContent).toBe('DRAFT');
    expect(text.getAttribute('textLength')).toBe('560');
    expect(text.getAttribute('font-weight')).toBe('bold');
    expect(marks[0]!.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

// docs/specs/034-text-documents/page-layout.md "Laying out" (Drawn in two layers): the paper under the writing, the
// page's header, footer, line numbers and lines between columns over it, so a page's edge never hides them.
describe('TextDocumentPaper and TextDocumentSheets', () => {
  const place = { story: 's1', key: 'k1', left: 96, width: 624, margin: 48 };
  const pages = [
    {
      width: 816,
      height: 1056,
      header: place,
      footer: { ...place, key: 'k2' },
      rules: [{ top: 96, bottom: 960, xs: [408] }],
    },
    { width: 816, height: 1056, header: { ...place, key: 'k3' } },
  ];

  it('draws each page\u2019s paper behind the writing, with its shadow, and nothing of the page over it', () => {
    const { container } = render(<TextDocumentPaper pages={pages} shadow />);
    const layer = container.firstElementChild as HTMLElement;
    expect(layer.className).toContain('-z-10');
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    const papers = [...container.querySelectorAll<HTMLElement>('[data-page-paper]')];
    expect(papers.map((p) => p.getAttribute('data-page-paper'))).toEqual(['1', '2']);
    expect(papers[1]!.className).toContain('text-document-sheet');
    expect(papers[1]!.className).toContain('shadow-sm');
    expect(papers[1]!.style.top).toBe(`${1056 + 12}px`);
    expect(
      container.querySelector('[data-page-sheet], [data-page-story], [data-column-line]'),
    ).toBeNull();
  });

  it('draws one sheet filling the frame before there are pages, without a shadow pageless', () => {
    const { container } = render(<TextDocumentPaper pages={null} shadow={false} />);
    const papers = container.querySelectorAll<HTMLElement>('.text-document-sheet');
    expect(papers).toHaveLength(1);
    expect(papers[0]!.className).toContain('inset-0');
    expect(papers[0]!.className).not.toContain('shadow-sm');
  });

  it('draws each page\u2019s header, footer and lines between columns over the writing, on no paper of their own', () => {
    const { container } = render(<TextDocumentSheets pages={pages} />);
    const layer = container.firstElementChild as HTMLElement;
    expect(layer.className).not.toContain('-z-10');
    expect(layer.className).toContain('pointer-events-none');
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    const sheets = [...container.querySelectorAll<HTMLElement>('[data-page-sheet]')];
    expect(sheets.map((s) => s.getAttribute('data-page-sheet'))).toEqual(['1', '2']);
    expect(sheets[1]!.style.top).toBe(`${1056 + 12}px`);
    expect(container.querySelector('.text-document-sheet')).toBeNull();
    expect(sheets[0]!.querySelectorAll('[data-page-story]')).toHaveLength(2);
    expect(
      sheets[1]!.querySelector('[data-page-story="header"]')?.getAttribute('data-story-key'),
    ).toBe('k3');
    expect(sheets[0]!.querySelector('[data-column-line]')).not.toBeNull();
  });

  it('draws nothing over the writing before there are pages', () => {
    const { container } = render(<TextDocumentSheets pages={null} />);
    expect(container.querySelector('[data-page-sheet]')).toBeNull();
  });

  it("draws an image watermark's picture at its box, through its washout when faded", () => {
    const pages = [{ width: 816, height: 1056 }];
    const look = {
      kind: 'image' as const,
      url: 'blob:logo',
      width: 240,
      height: 120,
      matrix: '1 0 0 0 0',
    };
    const { container } = render(<TextDocumentPaper pages={pages} shadow watermark={look} />);
    const mark = container.querySelector<SVGElement>('[data-watermark="image"]')!;
    const image = mark.querySelector('image')!;
    expect(image.getAttribute('href')).toBe('blob:logo');
    expect([image.getAttribute('width'), image.getAttribute('height')]).toEqual(['240', '120']);
    const filter = mark.querySelector('filter')!;
    expect(image.getAttribute('filter')).toBe(`url(#${filter.id})`);
    expect(mark.querySelector('feColorMatrix')!.getAttribute('values')).toBe('1 0 0 0 0');
  });
});
