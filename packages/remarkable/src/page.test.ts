// docs/specs/020-import-export/remarkable-import.md "The page format": rmscene's pages read as rmscene reads them, and
// every path a page can take, built block by block.
import { describe, expect, it } from 'vitest';
import { readPage, type RmPage } from './page';
import { pageBytes, V6_HEADER } from './testing/page-bytes';
import {
  deletedItem,
  fixture,
  glyphItem,
  groupItem,
  lineItem,
  oneLayerPage,
  rootText,
  ROOT,
  sceneInfo,
  sceneTree,
  treeNode,
} from './testing/pages';

const read = (bytes: Uint8Array): RmPage => {
  const r = readPage(bytes);
  if (!r.ok) throw new Error(r.rejection);
  return r.page;
};
const texts = (page: RmPage) => page.text?.paragraphs.map((p) => [p.style, p.text]);

describe('readPage on rmscene pages', () => {
  it('reads typed text as rmscene does (test_normal_ab)', () => {
    const page = read(fixture('Normal_AB.rm'));
    expect(texts(page)).toEqual([[1, 'AB']]);
    expect(page.text?.root).toMatchObject({ x: -468, y: 234, width: 936 });
    expect(page.lines).toEqual([]);
  });

  it('keeps each paragraph style (test_list)', () => {
    expect(texts(read(fixture('Bold_Heading_Bullet_Normal.rm')))).toEqual([
      [3, 'A'],
      [2, 'new line'],
      [4, 'B is a letter of the alphabet'],
      [1, 'C'],
    ]);
  });

  it('drops inline bold and italic (test_inline_formats)', () => {
    expect(texts(read(fixture('Normal_A_stroke_2_layers_v3.3.2.rm')))).toEqual([
      [1, 'A'],
      [1, 'v3.2.2'],
      [1, 'Normal bold italic'],
      [1, 'Bold italic normal'],
      [3, 'Bold line'],
      [1, 'Normal line'],
      [2, 'Heading line'],
    ]);
  });

  it('orders concurrent authors as the tablet does (test_crdt_concurrent_author_ordering)', () => {
    expect(texts(read(fixture('test-crdt-ordering.rm')))).toEqual([[2, 'A12_Z']]);
  });

  it('reads shader highlights and coloured ballpoints (test_color_tool_parsing)', () => {
    const page = read(fixture('Color_and_tool_v3.14.4.rm'));
    const shader = page.lines.filter((l) => l.tool === 23);
    expect(shader.length).toBeGreaterThan(0);
    expect(shader.every((l) => l.colour === 9 && l.rgba !== undefined)).toBe(true);
    const ballpoints = page.lines.filter((l) => l.tool === 15);
    expect(ballpoints.every((l) => [10, 11, 12].includes(l.colour))).toBe(true);
    expect(page.glyphs).toBe(6);
    expect(page.paper).toEqual([1620, 2160]);
  });

  it('reads highlighter colours from the line', () => {
    const page = read(fixture('More_color_highlight_shader_v3.15.4.2.rm'));
    const yellow = page.lines.find((l) => l.tool === 18);
    expect(yellow?.rgba).toEqual([255, 237, 117, 255]);
  });

  it('reads two layers of strokes', () => {
    const page = read(fixture('Normal_A_stroke_2_layers.rm'));
    expect(page.lines).toHaveLength(2);
    expect(page.layers).toEqual({ withLines: 2, hidden: 0 });
    expect(new Set(page.lines.map((l) => l.layer))).toEqual(new Set([0, 1]));
  });

  it('counts the highlights of a PDF', () => {
    expect(read(fixture('Wikipedia_highlighted_p1.rm')).glyphs).toBe(4);
  });

  it('reads every block of every page (test_files_fully_parsed)', () => {
    for (const name of [
      'Lines_v2.rm',
      'Lines_v2_updated.rm',
      'Normal_A_stroke_2_layers_v3.2.2.rm',
      'Wikipedia_highlighted_p2.rm',
      'With_SceneInfo_Block.rm',
    ]) {
      const page = read(fixture(name));
      expect([name, page.unknownBlocks, page.unreadableBlocks]).toEqual([name, 0, 0]);
    }
  });
});

describe('readPage refusals', () => {
  it('refuses an older page by name', () => {
    const v5 = new TextEncoder().encode('reMarkable .lines file, version=5          ');
    expect(readPage(v5)).toEqual({ ok: false, rejection: 'page-too-old' });
  });

  it('refuses bytes that are no page', () => {
    expect(readPage(new TextEncoder().encode('%PDF-1.7'))).toEqual({
      ok: false,
      rejection: 'page-unreadable',
    });
  });

  it('refuses a page whose first block is cut short', () => {
    const cut = pageBytes((w) => w.u32(100).u8(0).u8(1).u8(1).u8(5).u8(1));
    expect(readPage(cut)).toEqual({ ok: false, rejection: 'page-unreadable' });
    const stub = pageBytes((w) => w.u8(4).u8(0));
    expect(readPage(stub)).toEqual({ ok: false, rejection: 'page-unreadable' });
  });

  it('reads an empty page as empty', () => {
    expect(read(pageBytes(() => {}))).toMatchObject({ lines: [], unreadableBlocks: 0 });
  });
});

describe('readPage, block by block', () => {
  it('keeps the blocks before a cut and counts the cut', () => {
    const page = read(
      oneLayerPage((w) => {
        lineItem(w, { id: [1, 1], parent: [0, 11] });
        w.u32(500).u8(0);
      }),
    );
    expect(page.lines).toHaveLength(1);
    expect(page.unreadableBlocks).toBe(1);
  });

  it('passes over known blocks of no use, and counts unknown ones', () => {
    const page = read(
      oneLayerPage((w) => {
        w.block(0x09, 1, (b) => b.u8(0));
        w.block(0x0a, 1, (b) => b.int(1, 1));
        w.block(0x00, 1, (b) => b.id(1, 1, 1));
        w.block(0x42, 1, (b) => b.u8(1).u8(2));
      }),
    );
    expect(page.unknownBlocks).toBe(1);
    expect(page.unreadableBlocks).toBe(0);
  });

  it('counts a block it cannot read and reads on', () => {
    const page = read(
      oneLayerPage((w) => {
        // A line block whose value says it is a group.
        w.block(0x05, 2, (b) =>
          b
            .id(1, 0, 11)
            .id(2, 1, 1)
            .id(3, 0, 0)
            .id(4, 0, 0)
            .int(5, 0)
            .sub(6, (s) => s.u8(2)),
        );
        lineItem(w, { id: [1, 2], parent: [0, 11] });
      }),
    );
    expect(page.lines).toHaveLength(1);
    expect(page.unreadableBlocks).toBe(1);
  });

  it('places lines by their sequence and passes over deleted ones and tombstones', () => {
    const page = read(
      oneLayerPage((w) => {
        lineItem(w, { id: [1, 3], left: [1, 2], parent: [0, 11] }, { points: [{ x: 3, y: 3 }] });
        lineItem(w, { id: [1, 1], right: [1, 2], parent: [0, 11] }, { points: [{ x: 1, y: 1 }] });
        deletedItem(w, 0x05, { id: [1, 2], left: [1, 1], right: [1, 3], parent: [0, 11] });
        deletedItem(w, 0x08, { id: [1, 9], left: [1, 3], parent: [0, 11] });
        w.block(0x06, 1, (b) =>
          b
            .id(1, 0, 11)
            .id(2, 1, 8)
            .id(3, 0, 0)
            .id(4, 0, 0)
            .int(5, 0)
            .sub(6, (s) => s.u8(5)),
        );
      }),
    );
    expect(page.lines.map((l) => l.points[0]!.x)).toEqual([1, 3]);
  });

  it('reads a version 1 line, a move id and a colour', () => {
    const page = read(
      oneLayerPage((w) => {
        lineItem(
          w,
          { id: [1, 1], parent: [0, 11] },
          { points: [{ x: 5, y: 6, width: 12, pressure: 255 }] },
          1,
        );
        lineItem(
          w,
          { id: [1, 2], left: [1, 1], parent: [0, 11] },
          { moveId: true, rgba: 0xff102030 },
        );
      }),
    );
    expect(page.lines[0]!.points[0]).toMatchObject({ x: 5, y: 6, width: 12 });
    expect(page.lines[0]!.points[0]!.pressure).toBeCloseTo(255, 3);
    expect(page.lines[1]!.rgba).toEqual([0x10, 0x20, 0x30, 0xff]);
  });

  it('counts lines of an unknown version or with broken point data', () => {
    const page = read(
      oneLayerPage((w) => {
        lineItem(w, { id: [1, 1], parent: [0, 11] }, {}, 3);
        w.block(0x05, 2, (b) =>
          b
            .id(1, 0, 11)
            .id(2, 1, 2)
            .id(3, 0, 0)
            .id(4, 0, 0)
            .int(5, 0)
            .sub(6, (s) =>
              s
                .u8(3)
                .int(1, 15)
                .int(2, 0)
                .double(3, 1)
                .float(4, 0)
                .sub(5, (p) => p.u8(1).u8(2).u8(3))
                .id(6, 0, 1),
            ),
        );
      }),
    );
    expect(page.lines).toEqual([]);
    expect(page.unreadableBlocks).toBe(2);
  });

  it('leaves hidden layers out and counts them', () => {
    const page = read(
      pageBytes((w) => {
        sceneTree(w, [0, 11]);
        treeNode(w, [0, 11], { visible: false });
        groupItem(w, { id: [0, 13] }, [0, 11]);
        lineItem(w, { id: [1, 1], parent: [0, 11] });
      }),
    );
    expect(page.lines).toEqual([]);
    expect(page.layers.hidden).toBe(1);
  });

  it('counts tree records that contradict the tree', () => {
    const page = read(
      oneLayerPage((w) => {
        sceneTree(w, [0, 11]);
        treeNode(w, [0, 99]);
        groupItem(w, { id: [0, 14], left: [0, 13] }, [0, 77]);
        lineItem(w, { id: [1, 1], parent: [0, 55] });
      }),
    );
    expect(page.unreadableBlocks).toBe(4);
  });

  it('counts a cycle in a layer and a group that holds itself', () => {
    const cycle = read(
      oneLayerPage((w) => {
        lineItem(w, { id: [1, 1], left: [1, 2], parent: [0, 11] });
        lineItem(w, { id: [1, 2], left: [1, 1], parent: [0, 11] });
      }),
    );
    expect(cycle.unreadableBlocks).toBe(1);
    const loop = read(
      oneLayerPage((w) => {
        groupItem(w, { id: [0, 20], parent: [0, 11] }, [0, 11]);
      }),
    );
    expect(loop.unreadableBlocks).toBe(1);
  });

  it('counts the highlights of a PDF', () => {
    expect(read(oneLayerPage((w) => glyphItem(w, { id: [1, 1], parent: [0, 11] }))).glyphs).toBe(1);
  });

  it('hangs a group from the line of typed text it names, as rmc does', () => {
    const page = read(
      pageBytes((w) => {
        rootText(w, [{ id: [1, 16], text: 'A\nB' }], { y: 100 });
        sceneTree(w, [0, 11]);
        treeNode(w, [0, 11], { anchor: { char: [1, 17], originX: 30 } });
        groupItem(w, { id: [0, 13] }, [0, 11]);
        lineItem(w, { id: [1, 1], parent: [0, 11] }, { points: [{ x: 1, y: 2 }] });
      }),
    );
    // The newline (1:17) starts the second paragraph: 100 - 88 + 70.
    expect(page.lines[0]!.points[0]).toMatchObject({ x: 31, y: 84 });
  });

  it('hangs a group from the page when there is no text, and from nothing it cannot find', () => {
    const bottom = (anchor: [number, number], info?: [number, number]) =>
      read(
        pageBytes((w) => {
          if (info) sceneInfo(w, info);
          sceneTree(w, [0, 11]);
          treeNode(w, [0, 11], { anchor: { char: anchor, originX: 0 } });
          groupItem(w, { id: [0, 13] }, [0, 11]);
          lineItem(w, { id: [1, 1], parent: [0, 11] }, { points: [{ x: 0, y: 1 }] });
        }),
      ).lines[0]!.points[0]!.y;
    expect(bottom([0, 281474976710655])).toBe(1873);
    expect(bottom([0, 281474976710655], [1620, 2160])).toBe(2161);
    expect(bottom([0, 281474976710654])).toBe(1);
    expect(bottom([5, 5])).toBe(1);
  });

  it('hangs a group below a heading by its taller pitch', () => {
    const page = read(
      pageBytes((w) => {
        rootText(w, [{ id: [1, 16], text: 'H\nB' }], { y: 0, styles: [[[0, 0], 2]] });
        sceneTree(w, [0, 11]);
        treeNode(w, [0, 11], { anchor: { char: [1, 17], originX: 0 } });
        groupItem(w, { id: [0, 13] }, [0, 11]);
        lineItem(w, { id: [1, 1], parent: [0, 11] }, { points: [{ x: 0, y: 0 }] });
      }),
    );
    expect(page.lines[0]!.points[0]!.y).toBe(-88 + 150);
  });

  it('reads the scene info with and without its paper size', () => {
    expect(read(pageBytes((w) => sceneInfo(w, [1620, 2160]))).paper).toEqual([1620, 2160]);
    for (const fields of [1, 2, 3])
      expect(read(pageBytes((w) => sceneInfo(w, undefined, fields))).paper).toBeUndefined();
  });

  it('reads deleted text, format codes and stored styles', () => {
    const page = read(
      pageBytes((w) =>
        rootText(
          w,
          [
            { id: [1, 1], right: [1, 10], text: 'Hi' },
            { id: [1, 10], left: [1, 2], right: [1, 20], format: 1 },
            { id: [1, 20], left: [1, 10], right: [1, 30], deleted: 2 },
            { id: [1, 30], left: [1, 21], right: [1, 40], text: '' },
            { id: [1, 40], left: [1, 30], text: '\n!' },
            { id: [1, 50], left: [1, 41] },
          ],
          { styles: [[[1, 40], 6]] },
        ),
      ),
    );
    expect(texts(page)).toEqual([
      [1, 'Hi'],
      [6, '!'],
    ]);
  });

  it('counts a root text it cannot read', () => {
    const notRoot = pageBytes((w) => w.block(0x07, 1, (b) => b.id(1, 1, 1)));
    expect(read(notRoot).unreadableBlocks).toBe(1);
    const badMark = pageBytes((w) => rootText(w, [], { styles: [[[0, 0], 1]], mark: 3 }));
    expect(read(badMark).unreadableBlocks).toBe(1);
  });

  it('counts typed text whose sequence loops', () => {
    const page = read(
      pageBytes((w) =>
        rootText(w, [
          { id: [1, 1], left: [1, 5], text: 'a' },
          { id: [1, 5], left: [1, 1], text: 'b' },
        ]),
      ),
    );
    expect(page.text).toBeUndefined();
    expect(page.unreadableBlocks).toBe(1);
  });

  it('starts at the header', () => {
    expect(V6_HEADER).toHaveLength(43);
    expect(ROOT).toEqual([0, 1]);
  });
});
