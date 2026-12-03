import { describe, expect, it, vi } from 'vitest';
import { readInfoEntry } from '@livedoc/pdf-documents/info';
import * as pictures from '@livedoc/pdf-documents/pictures';
import { readBoardKey } from '@livedoc/remarkable';
import { run } from '../main';
import { fakeIo, NOW, TOKEN, type Route } from '../testing/fake-io';
import { drawingRect, pageSvg } from './send-page';

// `notebook send` (docs/specs/020-import-export/remarkable-import.md "Notes on a board", "What the CLI prints", R8, R9,
// R21, R29 to R31): a real PDF from the shared renderer and the one writer, on a fake host.

vi.mock('@livedoc/pdf-documents/pictures', async (actual) => {
  const real = await actual<typeof import('@livedoc/pdf-documents/pictures')>();
  return { ...real, writePicturePages: vi.fn(real.writePicturePages) };
});

const DOC = 'aaaa1111-0000-4000-8000-000000000001';
const HOST = 'https://docs.nu';
// A drawing as the renderer writes it: its root sized to its viewBox, then its paper.
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="-120 500 1600 400">\n<rect x="-120" y="500" width="1600" height="400" fill="#1e1e1e"/>\n<rect x="0" y="600" width="200" height="100" fill="#ff0000"/>\n</svg>';

const TABS = [
  { id: 'main', name: 'Roadmap', orderIndex: 0 },
  { id: 'storm', name: 'Storm', orderIndex: 1, kind: 'event-storming' },
  { id: 'notes', name: 'Notes', orderIndex: 2, kind: 'text-document' },
  { id: 'odd', name: 'Odd', orderIndex: 3 },
];

const host: Route = (_r, url) => {
  const path = url.pathname;
  if (path === '/api/capabilities')
    return Response.json({ apiBase: `${HOST}/api`, authEnabled: true, documentFormat: 2 });
  if (path === '/api/teams') return Response.json({ teams: [] });
  if (path === '/api/documents')
    return Response.json({ documents: [{ id: DOC, name: 'Plans', savedAt: NOW, ownerId: 'u' }] });
  if (path === `/api/documents/${DOC}`)
    return Response.json({ document: { id: DOC, name: 'Plans', presentation: null, tabs: TABS } });
  if (path === `/api/documents/${DOC}/tabs/odd/render.svg`) return new Response('<svg/>');
  if (/\/tabs\/(main|storm)\/render\.svg$/.test(path)) return new Response(SVG);
  return undefined;
};

async function cli(argv: string[], env: Record<string, string> = {}) {
  const io = fakeIo({ env: { LIVEDOC_TOKEN: TOKEN, ...env }, routes: [host] });
  const code = await run(argv, io);
  return { code, io, out: io.out(), err: io.err() };
}

describe('the page of a sent board', () => {
  it('reads the canvas rectangle a drawing covers from its root', () => {
    expect(drawingRect(SVG)).toEqual({ x: -120, y: 500, width: 1600, height: 400 });
    expect(drawingRect('<svg viewBox="1.5 -2e-3 10 20"><rect/></svg>')).toEqual({
      x: 1.5,
      y: -0.002,
      width: 10,
      height: 20,
    });
    expect(drawingRect('<svg width="10" height="10"/>')).toBeNull();
    expect(drawingRect('<svg viewBox="0 0 0 10"/>')).toBeNull();
    expect(drawingRect('not svg')).toBeNull();
  });

  it('shows the rectangle at the page’s pixels, on the drawing’s paper, the drawing in its place', () => {
    const rect = { x: -120, y: -366.67, width: 1600, height: 2133.33 };
    const page = pageSvg(SVG, drawingRect(SVG)!, rect);
    expect(page).toMatch(
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1800" height="2400" viewBox="-120 -366.67 1600 2133.33">\n<rect x="-120" y="-366.67" width="1600" height="2133.33" fill="#1e1e1e"\/>\n<svg x="-120" y="500" xmlns=/,
    );
    expect(page.endsWith('</svg>\n</svg>')).toBe(true);
    // A drawing with an XML prolog and no paper: the prolog goes, the paper is white.
    const bare = pageSvg(
      '<?xml version="1.0"?>\n<svg viewBox="0 0 10 10"></svg>',
      drawingRect(SVG)!,
      rect,
    );
    expect(bare).toContain('fill="#ffffff"');
    expect(bare).not.toContain('<?xml');
  });
});

describe('notebook send', () => {
  it('writes one portrait page naming the board, and answers the contract', async () => {
    const sent = await cli(['notebook', 'send', DOC, '--to', 'out/board.pdf', '--json']);
    expect(sent.code).toBe(0);
    const answer = JSON.parse(sent.out) as Record<string, unknown>;
    expect(Object.keys(answer)).toEqual(['documentId', 'tabId', 'file', 'bytes', 'page', 'rect']);
    const rect = { x: -120, y: -366.67, width: 1600, height: 2133.33 };
    expect(answer).toMatchObject({
      documentId: DOC,
      tabId: 'main',
      file: '/work/out/board.pdf',
      page: { width: 447.3, height: 596.4 },
      rect,
    });
    const bytes = sent.io.byteMap.get('/work/out/board.pdf')!;
    expect(answer.bytes).toBe(bytes.length);
    expect(await readInfoEntry(bytes, 'Title')).toBe('Roadmap');
    const key = readBoardKey((await readInfoEntry(bytes, 'LiveDocBoard'))!);
    expect(key).toEqual({ v: 1, documentId: DOC, tabId: 'main', rect });
    // One page of 447.3 by 596.4 points, drawn at 1800 by 2400 pixels, every one opaque.
    const [pages] = vi.mocked(pictures.writePicturePages).mock.calls.at(-1)!;
    expect(pages).toHaveLength(1);
    const [page] = pages;
    expect([page!.pageWidth, page!.pageHeight]).toEqual([447.3, 596.4]);
    expect([page!.width, page!.height, page!.rgb.length]).toEqual([1800, 2400, 1800 * 2400 * 3]);
    // The page's corner is the drawing's paper, past the drawing.
    expect([...page!.rgb.slice(0, 3)]).toEqual([0x1e, 0x1e, 0x1e]);
    // Canvas (100, 650), inside the red box, lands where the rect maps it: 1800 px over 1600 canvas px.
    const at = (canvasX: number, canvasY: number) => {
      const px = Math.floor(((canvasX - rect.x) * 1800) / rect.width);
      const py = Math.floor(((canvasY - rect.y) * 2400) / rect.height);
      const i = (py * 1800 + px) * 3;
      return [...page!.rgb.slice(i, i + 3)];
    };
    expect(at(100, 650)).toEqual([255, 0, 0]);
    expect(at(100, 750)).toEqual([0x1e, 0x1e, 0x1e]);
  });

  it('sends an Event Storming board, and prints a line without --json', async () => {
    const sent = await cli(['notebook', 'send', DOC, '--tab', 'Storm', '--to', '/tmp/storm.pdf']);
    expect(sent.code).toBe(0);
    expect(sent.out).toMatch(new RegExp(`^/tmp/storm\\.pdf  1 page · \\d+ KB · ${DOC} storm\\n$`));
  });

  it('refuses a tab with no canvas, exit 1, drawing nothing', async () => {
    const sent = await cli(['notebook', 'send', DOC, '--tab', 'Notes', '--to', 'n.pdf', '--json']);
    expect(sent.code).toBe(1);
    expect(JSON.parse(sent.err)).toMatchObject({
      error: 'tab-not-drawable',
      message: 'The tab "Notes" has no canvas to send: it is a text-document.',
    });
    expect(sent.io.byteMap.has('/work/n.pdf')).toBe(false);
  });

  it('answers not_found for a tab that is not there, exit 3', async () => {
    const sent = await cli(['notebook', 'send', DOC, '--tab', 'Nope', '--to', 'n.pdf', '--json']);
    expect(sent.code).toBe(3);
    expect(JSON.parse(sent.err)).toMatchObject({ error: 'not_found' });
  });

  it('needs --to', async () => {
    const sent = await cli(['notebook', 'send', DOC]);
    expect(sent.code).toBe(2);
  });

  it('refuses a drawing with no size, exit 7', async () => {
    const sent = await cli(['notebook', 'send', DOC, '--tab', 'Odd', '--to', 'o.pdf', '--json']);
    expect(sent.code).toBe(7);
    expect(JSON.parse(sent.err)).toMatchObject({ error: 'render-unreadable' });
  });

  it('says so when the writer refuses the page, exit 7, writing nothing', async () => {
    vi.mocked(pictures.writePicturePages).mockResolvedValueOnce({
      ok: false,
      refusal: 'page_size',
    });
    const sent = await cli(['notebook', 'send', DOC, '--to', 'w.pdf', '--json']);
    expect(sent.code).toBe(7);
    expect(JSON.parse(sent.err)).toMatchObject({
      error: 'pdf-unwritten',
      message: 'The PDF could not be written: page_size.',
    });
    expect(sent.io.byteMap.has('/work/w.pdf')).toBe(false);
  });

  it('shows an internal error itself under LIVEDOC_DEBUG=1, as its hint asks', async () => {
    vi.mocked(pictures.writePicturePages).mockRejectedValueOnce(new Error('boom'));
    const failed = await cli(['notebook', 'send', DOC, '--to', 'x.pdf'], { LIVEDOC_DEBUG: '1' });
    expect(failed.code).toBe(7);
    expect(failed.err).toContain('[cli] internal Error: boom');
    // An error without a stack shows its message.
    vi.mocked(pictures.writePicturePages).mockRejectedValueOnce(
      Object.assign(new Error('bare'), { stack: undefined }),
    );
    expect(
      (await cli(['notebook', 'send', DOC, '--to', 'x.pdf'], { LIVEDOC_DEBUG: '1' })).err,
    ).toContain('[cli] internal bare');
    vi.mocked(pictures.writePicturePages).mockRejectedValueOnce('odd');
    expect(
      (await cli(['notebook', 'send', DOC, '--to', 'x.pdf'], { LIVEDOC_DEBUG: '1' })).err,
    ).toContain('[cli] internal odd');
  });
});
