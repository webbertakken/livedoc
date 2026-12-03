// docs/specs/020-import-export/remarkable-import.md "Mapping", each rule against a page read and its scene landed.
import { landBoardScene, type SceneInk, type SceneTextItem } from '@livedoc/board-scene';
import { GREY_PEN_COLOUR, penColourHex } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import type { RmLine } from './blocks';
import { pageScene, RM_NOTE, RM_TEXT_FONT_PX } from './mapping';
import { readPage, type RmPage, type RmPlacedLine } from './page';
import { fixture } from './testing/pages';

const page = (over: Partial<RmPage> = {}): RmPage => ({
  lines: [],
  layers: { withLines: 1, hidden: 0 },
  unknownBlocks: 0,
  unreadableBlocks: 0,
  glyphs: 0,
  ...over,
});
const line = (over: Partial<RmLine> = {}): RmPlacedLine => ({
  tool: 15,
  colour: 0,
  thicknessScale: 2,
  points: [
    { x: -10, y: 20, speed: 0, direction: 0, width: 8, pressure: 255 },
    { x: 10, y: 40, speed: 0, direction: 0, width: 12, pressure: 0 },
    { x: 30, y: 60, speed: 0, direction: 0, width: 16, pressure: 300 },
  ],
  layer: 0,
  ...over,
});
const inks = (p: RmPage) => pageScene(p, 1).items.filter((i): i is SceneInk => i.kind === 'ink');
const light = (name: Parameters<typeof penColourHex>[0]) => ({ hex: penColourHex(name, 'light') });

describe('pageScene', () => {
  it('lands a pen line as ink with its pressure, moved right by half the page', () => {
    const [ink] = inks(page({ lines: [line()] }));
    expect(ink!.points).toEqual([
      { x: 692, y: 20, p: 1 },
      { x: 712, y: 40, p: 0 },
      { x: 732, y: 60, p: 1 },
    ]);
    // The median width, a quarter unit each.
    expect(ink!.stroke).toEqual({ colour: 'ink', widthPx: 3 });
    expect(ink!.highlighter).toBeUndefined();
  });

  it('measures x from the centre of the page it states', () => {
    const [ink] = inks(page({ lines: [line()], paper: [1620, 2160] }));
    expect(ink!.points[0]!.x).toBe(800);
  });

  it('takes the width from the thickness scale when the points carry none', () => {
    const flat = line({ points: [{ x: 0, y: 0, speed: 0, direction: 0, width: 0, pressure: 9 }] });
    expect(inks(page({ lines: [flat] }))[0]!.stroke.widthPx).toBeCloseTo(3.6);
  });

  it('gives each tablet colour its stock colour', () => {
    const colours = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13].map(
      (colour) => inks(page({ lines: [line({ colour })] }))[0]!.stroke.colour,
    );
    expect(colours).toEqual([
      'ink',
      light(GREY_PEN_COLOUR),
      { hex: '#ffffff' },
      light('yellow'),
      light('green'),
      light('pink'),
      light('blue'),
      light('red'),
      light(GREY_PEN_COLOUR),
      light('green'),
      light('teal'),
      light('violet'),
      light('yellow'),
    ]);
  });

  it('gives a colour it does not know its own hex, else ink', () => {
    expect(
      inks(page({ lines: [line({ colour: 40, rgba: [1, 2, 255, 255] })] }))[0]!.stroke.colour,
    ).toEqual({
      hex: '#0102ff',
    });
    expect(inks(page({ lines: [line({ colour: 40 })] }))[0]!.stroke.colour).toBe('ink');
  });

  it('lands highlighters and the shader as highlighter marks in their own colour', () => {
    const marks = inks(
      page({
        lines: [
          line({ tool: 18, colour: 9, rgba: [255, 237, 117, 255] }),
          line({ tool: 23, colour: 9, rgba: [33, 30, 28, 64] }),
          line({ tool: 5, colour: 9 }),
          line({ tool: 5, colour: 6 }),
        ],
      }),
    );
    expect(marks.map((m) => [m.highlighter, m.stroke.colour])).toEqual([
      [true, { hex: '#ffed75' }],
      [true, { hex: '#211e1c' }],
      [true, light('yellow')],
      [true, light('blue')],
    ]);
  });

  it('lands nothing for an eraser and counts textures as degraded', () => {
    const scene = pageScene(
      page({
        lines: [line({ tool: 6 }), line({ tool: 8 }), line({ tool: 1 }), line({ tool: 21 })],
      }),
      1,
    );
    expect(scene.items).toHaveLength(2);
    expect(scene.notes).toEqual([{ rule: RM_NOTE.textures, count: 2 }]);
  });

  it('names the tab after its page and notes every loss', () => {
    const scene = pageScene(
      page({
        layers: { withLines: 3, hidden: 1 },
        unknownBlocks: 1,
        unreadableBlocks: 2,
        glyphs: 4,
      }),
      7,
    );
    expect(scene).toMatchObject({ source: 'remarkable', title: 'Page 7', authoredOn: 'light' });
    expect(scene.notes).toEqual([
      { rule: RM_NOTE.layers, count: 3 },
      { rule: RM_NOTE.hiddenLayers, count: 1, kind: 'skipped' },
      { rule: RM_NOTE.unknownParts, count: 3, kind: 'skipped' },
      { rule: RM_NOTE.pdfHighlights, count: 4, kind: 'skipped' },
    ]);
  });

  it('lands typed text as one plain text box, styles counted', () => {
    const read = readPage(fixture('Normal_A_stroke_2_layers_v3.3.2.rm'));
    if (!read.ok) throw new Error(read.rejection);
    const scene = pageScene(read.page, 1);
    const text = scene.items.find((i): i is SceneTextItem => i.kind === 'text')!;
    expect(text.text).toEqual({
      text: 'A\nv3.2.2\nNormal bold italic\nBold italic normal\nBold line\nNormal line\nHeading line',
      fontPx: RM_TEXT_FONT_PX,
      family: 'sans',
      colour: 'ink',
    });
    expect(text).toMatchObject({ x: 234, y: 234 - 88 + 70 - 32, width: 936, sizing: 'wrap' });
    // Two paragraphs with inline formats, a bold line and a heading.
    expect(scene.notes).toContainEqual({ rule: RM_NOTE.textStyles, count: 4 });
  });

  // remarkable-import.md "Notes on a board", R32: a sent board's page framed onto the canvas rectangle it showed.
  it('frames a page onto a canvas rectangle: from the frame\u2019s page centre, scaled, then moved', () => {
    const frame = { x: -100, y: 50, scale: 2, pageWidth: 1404 };
    const [ink] = pageScene(page({ lines: [line()], paper: [1620, 2160] }), 1, frame).items.filter(
      (i): i is SceneInk => i.kind === 'ink',
    );
    // (x + 702) * 2 - 100, y * 2 + 50: the frame's page width, not the page's own paper.
    expect(ink!.points.map(({ x, y }) => [x, y])).toEqual([
      [1284, 90],
      [1324, 130],
      [1364, 170],
    ]);
    expect(ink!.stroke.widthPx).toBe(6);
    const read = readPage(fixture('Normal_A_stroke_2_layers_v3.3.2.rm'));
    if (!read.ok) throw new Error(read.rejection);
    const text = pageScene(read.page, 1, frame).items.find(
      (i): i is SceneTextItem => i.kind === 'text',
    )!;
    // The unframed box at (234, 184), 936 wide, at 32 px: each doubled, then moved.
    expect(text).toMatchObject({ x: 368, y: 418, width: 1872 });
    expect(text.text.fontPx).toBe(RM_TEXT_FONT_PX * 2);
    expect(text.height).toBe(
      pageScene(read.page, 1).items.find((i): i is SceneTextItem => i.kind === 'text')!.height * 2,
    );
  });

  it('lands no text box for blank typed text', () => {
    const read = readPage(fixture('Lines_v2_updated.rm'));
    if (!read.ok) throw new Error(read.rejection);
    expect(pageScene(read.page, 1).items.every((i) => i.kind === 'ink')).toBe(true);
  });

  it('lands every rmscene page through the one landing', () => {
    for (const name of [
      'More_color_highlight_shader_v3.15.4.2.rm',
      'Bold_Heading_Bullet_Normal.rm',
    ]) {
      const read = readPage(fixture(name));
      if (!read.ok) throw new Error(read.rejection);
      let n = 0;
      const landed = landBoardScene(pageScene(read.page, 1), {
        profile: 'whiteboard',
        placement: { kind: 'origin' },
        mintId: () => `el-${n++}`,
        log: () => {},
      });
      expect(landed.ok).toBe(true);
      if (landed.ok) expect(landed.elements.length).toBeGreaterThan(0);
    }
  });
});
