import { describe, expect, it, vi } from 'vitest';
import { DRAWING_TOO_LARGE_MESSAGE } from '@livedoc/document';

// The rasteriser is WASM; the order of the blocks is what is under test.
const drawn: string[] = [];
vi.mock('./render', () => ({
  svgToPngBase64: async (svg: string) => {
    drawn.push(svg);
    return 'cG5n';
  },
}));

// Each picture's bytes: a PNG header of a full-screen retina screenshot's size (2880x1800, 5.2 megapixels).
const fetched: string[] = [];
vi.mock('./api', () => ({
  apiFetch: async (_env: unknown, _token: string, path: string) => {
    fetched.push(path);
    const b = new Uint8Array(24);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, 2880);
    new DataView(b.buffer).setUint32(20, 1800);
    return new Response(b, { headers: { 'Content-Type': 'image/png' } });
  },
  apiJson: async () => {
    throw new Error('not read');
  },
  // A text document's pages, as the api draws them.
  clientFor: () => ({
    json: async (path: string) => {
      fetched.push(path);
      return {
        pages: [{ number: 1, width: 816, height: 1056, svg: '<svg id="page"/>' }],
        pageCount: 4,
        approximate: true,
      };
    },
  }),
  // A spreadsheet's sheet tab, as the api draws it.
  apiText: async (_env: unknown, _token: string, path: string) => {
    fetched.push(path);
    return { text: '<svg id="sheet"/>', etag: null };
  },
}));

const { imageResult, tabFontIds, tabPreview } = await import('./image-result');

describe('imageResult', () => {
  it('puts the structured result first, then the notes, then the preview', async () => {
    const result = await imageResult({ id: 'd' }, { id: 't', name: 'T', elements: [] }, undefined, [
      '0 crossings · 0 behind · 0 overlaps · empty → clean',
    ]);
    expect(result.content.map((block) => block.type)).toEqual(['text', 'text', 'image']);
    expect(result.content[1]).toEqual({
      type: 'text',
      text: '0 crossings · 0 behind · 0 overlaps · empty → clean',
    });
    expect(result.structuredContent).toEqual({ id: 'd' });
  });

  it('adds no note when given none', async () => {
    const result = await imageResult({ id: 'd' }, { id: 't', name: 'T', elements: [] });
    expect(result.content.map((block) => block.type)).toEqual(['text', 'image']);
  });
});

describe('tabFontIds', () => {
  it("asks for Inter's italics only when some text is italic, its own or a run's", () => {
    const tab = (elements: unknown[]) => ({ id: 't', name: 'T', elements }) as never;
    const text = { id: 'a', type: 'text', x: 0, y: 0, width: 10, height: 10, label: 'x' };
    expect(tabFontIds(tab([text]))).not.toContain('inter-italic');
    expect(tabFontIds(tab([{ ...text, textItalic: true }]))).toContain('inter-italic');
    expect(tabFontIds(tab([{ ...text, runs: [{ text: 'x', italic: true }] }]))).toContain(
      'inter-italic',
    );
  });
});

describe('tabPreview', () => {
  it('says in words that a tab holds too much to draw', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const label = 'a\n'.repeat(400_000);
    const box = { id: 'a', type: 'shape', shape: 'square', x: 0, y: 0, width: 9, height: 9, label };
    const blocks = await tabPreview({ id: 't', name: 'Full', elements: [box] } as never);
    expect(blocks).toEqual([{ type: 'text', text: DRAWING_TOO_LARGE_MESSAGE }]);
  });

  it('draws a Pages tab as its pages, its content and faces fetched together', async () => {
    drawn.length = 0;
    const tab = {
      id: 't',
      name: 'Deck',
      elements: [
        {
          id: 'a',
          type: 'shape',
          shape: 'square',
          x: 40,
          y: 40,
          width: 100,
          height: 60,
          label: 'On slide',
        },
      ],
      opensIn: 'pages',
      pages: [{ id: 'p1', orientation: 'landscape', kind: 'slide', size: 'slide' }],
    } as never;
    const blocks = await tabPreview(tab);
    expect(blocks).toMatchObject([{ type: 'image', mimeType: 'image/png' }]);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toMatch(/^<svg /);
  });

  it('draws pictures within the budget and says how many it left as placeholders', async () => {
    drawn.length = 0;
    fetched.length = 0;
    const picture = (id: string, x: number) => ({
      id,
      type: 'image',
      imageId: `img-${id}`,
      x,
      y: 0,
      width: 300,
      height: 200,
    });
    const tab = {
      id: 't',
      name: 'Screens',
      elements: [picture('a', 0), picture('b', 320), picture('c', 640)],
    } as never;
    const blocks = await tabPreview(tab, { env: {} as never, token: 't' });
    // One screenshot fits 8 megapixels, the second and third would pass it.
    expect(blocks).toEqual([
      {
        type: 'text',
        text: '2 pictures are drawn as a placeholder in this preview, which draws only so many pixels; the document holds them as placed, and the editor shows them.',
      },
      { type: 'image', data: 'cG5n', mimeType: 'image/png' },
    ]);
    expect(drawn[0]!.match(/data:image\/png;base64/g)).toHaveLength(1);
    expect(fetched).toEqual(['/images/img-a', '/images/img-b', '/images/img-c']);
  });

  it('budgets the pictures on a Pages tab’s pages too', async () => {
    drawn.length = 0;
    const shot = (id: string, x: number) => ({
      id,
      type: 'image',
      imageId: `img-${id}`,
      x,
      y: 40,
      width: 400,
      height: 250,
    });
    const tab = {
      id: 't',
      name: 'Deck',
      opensIn: 'pages',
      elements: [shot('a', 40), shot('b', 480)],
      pages: [{ id: 'p1', orientation: 'landscape', kind: 'slide', size: 'slide' }],
    } as never;
    const blocks = await tabPreview(tab, { env: {} as never, token: 't' });
    expect(blocks.map((b) => b.type)).toEqual(['text', 'image']);
    expect(blocks[0]).toMatchObject({ text: expect.stringMatching(/^1 picture is drawn/) });
  });

  it('adds no note when every picture is drawn', async () => {
    const tab = {
      id: 't',
      name: 'One',
      elements: [{ id: 'a', type: 'image', imageId: 'one', x: 0, y: 0, width: 30, height: 20 }],
    } as never;
    const blocks = await tabPreview(tab, { env: {} as never, token: 't' });
    expect(blocks.map((b) => b.type)).toEqual(['image']);
  });
});

describe('a spreadsheet tab’s preview', () => {
  it('is the api’s render of its sheet, all of it or a range', async () => {
    drawn.length = 0;
    fetched.length = 0;
    const tab = { id: 'sheet tab', name: 'Costs', kind: 'sheet', elements: [] } as never;
    const auth = { env: {} as never, token: 't', documentId: 'doc 1' };
    expect(await tabPreview(tab, auth)).toEqual([
      { type: 'image', data: 'cG5n', mimeType: 'image/png' },
    ]);
    await tabPreview(tab, auth, 'A1:D9');
    expect(fetched).toEqual([
      '/documents/doc%201/tabs/sheet%20tab/render.svg',
      '/documents/doc%201/tabs/sheet%20tab/render.svg?range=A1%3AD9',
    ]);
    expect(drawn).toEqual(['<svg id="sheet"/>', '<svg id="sheet"/>']);
  });

  it('is drawn as any tab without a document to ask', async () => {
    fetched.length = 0;
    const tab = { id: 't', name: 'Costs', kind: 'sheet', elements: [] } as never;
    await tabPreview(tab);
    expect(fetched).toEqual([]);
  });
});

describe('a text document tab’s preview', () => {
  it('is its first page as the api draws it, said to be approximate', async () => {
    drawn.length = 0;
    fetched.length = 0;
    const tab = { id: 'w', name: 'Plan', kind: 'text-document', elements: [] } as never;
    const blocks = await tabPreview(tab, { env: {} as never, token: 't', documentId: 'd' });
    expect(blocks.map((b) => b.type)).toEqual(['text', 'image']);
    expect(blocks[0]).toMatchObject({ text: expect.stringMatching(/^An approximate preview/) });
    expect(fetched).toEqual(['/documents/d/tabs/w/page-previews']);
    expect(drawn).toEqual(['<svg id="page"/>']);
  });
});
