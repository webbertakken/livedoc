import { describe, expect, it } from 'vitest';
import { writeMarkdown } from '../exports/markdown';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { LiveThreads } from '../live/live-threads';
import type { Block, Inline, Paragraph } from '../model/blocks';
import type { Picture } from '../model/pictures';
import type { Table } from '../model/tables';
import type { TextDocument } from '../model/text-document';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { mergeFileText } from './file-merge';

// docs/specs/027-repositories/native-files.md "A text document", both moved: tables merged row by row and cell by
// cell, a table whose columns changed taken whole or noted; objects in a line merged as characters, one property at a
// time, a picture's image by what it holds.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const AUTHOR = { key: 'k1', name: 'Ada', colour: '#123456' };

function merge(base: TextDocument | null, ours: TextDocument | Uint8Array[], file: TextDocument) {
  let n = 0;
  const state = Array.isArray(ours) ? ours : [TextDocumentState.fromDocument(ours)];
  const result = mergeFileText({
    state,
    format: 'odf',
    base,
    file,
    path: 'docs/Plan.fodt',
    author: AUTHOR,
    now: 1_000,
    newId: () => `id${++n}`,
  });
  const after = result.update ? [...state, result.update] : [...state];
  const model = readLiveDocument(TextDocumentState.load(after), 'odf');
  return { result, after, model, text: writeMarkdown(model).trim() };
}

const md = (base: string, ours: string, file: string) =>
  merge(modelOf(base), modelOf(ours), modelOf(file));

const notesOf = (state: readonly Uint8Array[]) =>
  LiveThreads.read(TextDocumentState.load(state)).map((t) => [t.quote, t.comments[0]!.text]);

const tableOf = (model: TextDocument) => model.body.find((b): b is Table => b.type === 'table')!;
const withTable = (model: TextDocument, change: (t: Table) => Table): TextDocument => ({
  ...model,
  body: model.body.map((b) => (b.type === 'table' ? change(b) : b)),
});
const shaded =
  (background: string) =>
  (t: Table): Table => ({
    ...t,
    rows: t.rows.map((row, r) =>
      r === 1
        ? {
            ...row,
            cells: row.cells.map((c, k) =>
              k === 0 ? { ...c, props: { ...c.props, background } } : c,
            ),
          }
        : row,
    ),
  });

const TABLE = '| A | B |\n| --- | --- |\n| 1 | 2 |';

describe('mergeFileText tables', () => {
  it('merges each cell: LiveDoc’s cell and the file’s cell both stand', () => {
    const { text, result } = md(
      TABLE,
      '| A | B |\n| --- | --- |\n| 1, here | 2 |',
      '| A | B |\n| --- | --- |\n| 1 | 2, there |',
    );
    expect(text).toBe('| A | B |\n| --- | --- |\n| 1, here | 2, there |');
    expect(result.unapplied).toEqual([]);
    expect(result.conflicts).toEqual([]);
  });

  it('takes a row the file added and one it removed', () => {
    const added = md(TABLE, TABLE, `${TABLE}\n| 3 | 4 |`);
    expect(added.text).toBe(`${TABLE}\n| 3 | 4 |`);
    const removed = md(`${TABLE}\n| 3 | 4 |`, `${TABLE}\n| 3 | 4 |`, TABLE);
    expect(removed.text).toBe(TABLE);
  });

  it('takes a cell’s formatting only the file changed, and notes one both changed', () => {
    const base = modelOf(TABLE);
    const taken = merge(base, base, withTable(base, shaded('#ff0000')));
    expect(tableOf(taken.model).rows[1]!.cells[0]!.props.background).toBe('#ff0000');
    const both = merge(
      base,
      withTable(base, shaded('#00ff00')),
      withTable(base, shaded('#ff0000')),
    );
    expect(tableOf(both.model).rows[1]!.cells[0]!.props.background).toBe('#00ff00');
    expect(both.result.conflicts).toEqual([{ paragraph: 1, kind: 'formatting' }]);
    expect(notesOf(both.after)[0]![1]).toBe(
      'Not applied from docs/Plan.fodt: formatting: cell background #ff0000',
    );
  });

  it('notes a cell both changed differently on LiveDoc’s paragraph in it', () => {
    const { result, after } = md(
      TABLE,
      '| A | B |\n| --- | --- |\n| one | 2 |',
      '| A | B |\n| --- | --- |\n| uno | 2 |',
    );
    expect(result.conflicts).toEqual([{ paragraph: 3, kind: 'text' }]);
    expect(notesOf(after)).toEqual([['one', 'Not applied from docs/Plan.fodt: uno']]);
  });

  it('takes the file’s table whole when it changed the columns and LiveDoc left it', () => {
    const wide = '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |';
    expect(md(TABLE, TABLE, wide).text).toBe(wide);
  });

  it('keeps LiveDoc’s table, noting the file’s, when the file changed the columns and LiveDoc a cell', () => {
    const { text, result, after } = md(
      TABLE,
      '| A | B |\n| --- | --- |\n| 1, here | 2 |',
      '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |',
    );
    expect(text).toBe('| A | B |\n| --- | --- |\n| 1, here | 2 |');
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'table' }]);
    expect(notesOf(after)[0]![1]).toBe("Not applied from docs/Plan.fodt: the file's table");
  });

  it('adds a table the file added and removes one it removed', () => {
    expect(md('Intro.', 'Intro.', `Intro.\n\n${TABLE}`).text).toBe(`Intro.\n\n${TABLE}`);
    const removed = md(`Intro.\n\n${TABLE}`, `Intro, edited.\n\n${TABLE}`, 'Intro.');
    expect(removed.text).toBe('Intro, edited.');
    expect(removed.result.results).toContain('removed 1 table');
  });

  it('keeps a table LiveDoc changed that the file removed, noted removed', () => {
    const { text, after } = md(
      `Intro.\n\n${TABLE}`,
      'Intro.\n\n| A | B |\n| --- | --- |\n| 1, here | 2 |',
      'Intro.',
    );
    expect(text).toBe('Intro.\n\n| A | B |\n| --- | --- |\n| 1, here | 2 |');
    expect(notesOf(after)).toEqual([['A', 'Not applied from docs/Plan.fodt: removed']]);
  });
});

const PNG = (seed: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, seed]);

/** The model with a picture after the first paragraph's text. */
function withPicture(
  model: TextDocument,
  picture: Partial<Picture> = {},
  bytes = PNG(1),
): TextDocument {
  const inline: Picture = {
    type: 'picture',
    media: 'm1',
    width: 100,
    height: 50,
    props: {},
    ...picture,
  };
  return {
    ...model,
    media: { ...model.media, [inline.media]: { mediaType: 'image/png', bytes } },
    body: model.body.map((b: Block, i): Block =>
      i === 0 && b.type === 'paragraph' ? { ...b, inlines: [...b.inlines, inline as Inline] } : b,
    ),
  };
}
const pictureOf = (model: TextDocument) =>
  (model.body[0] as Paragraph).inlines.find((i): i is Picture => i.type === 'picture');

describe('mergeFileText objects in a line', () => {
  it('adds a picture the file added, its image with it', () => {
    const base = modelOf('Look here.\n\nEnd.');
    const { model, result } = merge(base, modelOf('Look here.\n\nEnd, edited.'), withPicture(base));
    expect(pictureOf(model)).toMatchObject({ width: 100, height: 50 });
    expect(model.media?.[pictureOf(model)!.media]).toMatchObject({ mediaType: 'image/png' });
    expect(result.unapplied).toEqual([]);
  });

  it('takes a picture’s size only the file changed, and notes one both changed', () => {
    const base = withPicture(modelOf('Look here.'));
    const taken = merge(base, base, withPicture(modelOf('Look here.'), { width: 120 }));
    expect(pictureOf(taken.model)!.width).toBe(120);
    const both = merge(
      base,
      withPicture(modelOf('Look here.'), { width: 80 }),
      withPicture(modelOf('Look here.'), { width: 120 }),
    );
    expect(pictureOf(both.model)!.width).toBe(80);
    expect(notesOf(both.after)[0]![1]).toBe(
      'Not applied from docs/Plan.fodt: formatting: picture width 120',
    );
  });

  it('takes a picture’s image the file replaced', () => {
    const base = withPicture(modelOf('Look here.'));
    const { model } = merge(base, base, withPicture(modelOf('Look here.'), {}, PNG(2)));
    expect(model.media?.[pictureOf(model)!.media]).toMatchObject({ bytes: PNG(2) });
  });

  it('removes a picture the file removed, unless LiveDoc changed it', () => {
    const base = withPicture(modelOf('Look here.'));
    expect(pictureOf(merge(base, base, modelOf('Look here.')).model)).toBeUndefined();
    const kept = merge(
      base,
      withPicture(modelOf('Look here.'), { width: 80 }),
      modelOf('Look here.'),
    );
    expect(pictureOf(kept.model)!.width).toBe(80);
    expect(notesOf(kept.after)[0]![1]).toBe('Not applied from docs/Plan.fodt: removed');
  });
});
