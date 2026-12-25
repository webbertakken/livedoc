// @vitest-environment jsdom
// docs/specs/034-text-documents/live-editing-and-storage.md "What a page cannot draw": a node, a mark or an attribute
// that a newer build wrote, and an element that is broken, stay in the live state as they are. The page draws what it
// can, shows that something is there, sends no change that nobody made, and leaves it alone in the changes beside it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { splitBlock, toggleMark } from 'prosemirror-commands';
import { Schema, type Node as PmNode } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { ySyncPlugin } from 'y-prosemirror';
import { TextDocument, TextDocumentState, type Block } from '@livedoc/text-documents';
import { textDocumentSchema } from './text-document-schema';
import { UNDRAWN_BLOCK, UNDRAWN_INLINE, undrawnReporter } from './text-document-undrawn';

const ROOM = 'room';
const spec = textDocumentSchema.spec;

/** The build after this one: a new object in the line, a new block, a new mark, a new attribute on a paragraph. */
const newerSchema = new Schema({
  nodes: spec.nodes
    .update('paragraph', {
      ...spec.nodes.get('paragraph')!,
      attrs: { ...spec.nodes.get('paragraph')!.attrs, glow: { default: null } },
    })
    .addToEnd('shiny', {
      group: 'inline',
      inline: true,
      content: 'text*',
      attrs: { hue: { default: null } },
      toDOM: () => ['b', 0],
    })
    .addToEnd('gallery', { group: 'block', content: 'paragraph+', toDOM: () => ['section', 0] }),
  marks: spec.marks.addToEnd('sparkle', { attrs: { size: { default: 1 } }, toDOM: () => ['i', 0] }),
});

const views: EditorView[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  vi.restoreAllMocks();
});
let warned: unknown[][] = [];
beforeEach(() => {
  warned = [];
  vi.spyOn(console, 'warn').mockImplementation((...line: unknown[]) => {
    warned.push(line);
  });
});

const paragraph = (text: string): Block => ({
  type: 'paragraph',
  style: 'Normal',
  props: {},
  inlines: text ? [{ type: 'run', text, props: {} }] : [],
});

const stateOf = (...texts: string[]): Uint8Array =>
  TextDocumentState.fromDocument({
    ...TextDocument.blank({ format: 'ooxml' }),
    body: texts.map(paragraph),
  });

type Page = {
  doc: Y.Doc;
  view: EditorView;
  /** What the page sent the room. */
  sent: Uint8Array[];
  told: [string, unknown][];
};

async function page(
  schema: Schema,
  state: Uint8Array,
  change?: (doc: Y.Doc) => void,
): Promise<Page> {
  const doc = TextDocumentState.load([state]);
  if (change) doc.transact(() => change(doc), ROOM);
  const sent: Uint8Array[] = [];
  const told: [string, unknown][] = [];
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== ROOM) sent.push(update);
  });
  const view = new EditorView(document.createElement('div'), {
    state: EditorState.create({
      schema,
      plugins: [
        ySyncPlugin(TextDocumentState.body(doc), {
          onUndrawn: (name, why) => told.push([name, why]),
        }),
      ],
    }),
  });
  views.push(view);
  // The binding takes the editor over once its first render has run.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { doc, view, sent, told };
}

const share = (from: Page, to: Page): void =>
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), ROOM);

const xml = (at: Page): string => TextDocumentState.body(at.doc).toJSON();
const blocks = (node: PmNode): string[] =>
  node.content.content.map((block) => `${block.type.name}:${block.textContent}`);
const insert = (at: Page, pos: number, node: PmNode): void =>
  at.view.dispatch(at.view.state.tr.insert(pos, node));
const type = (at: Page, pos: number, text: string): void =>
  at.view.dispatch(at.view.state.tr.insertText(text, pos));

/** A page of the newer build with `change` made in it, and a page of this build that heard it. */
async function beside(texts: string[], change: (newer: Page) => void): Promise<[Page, Page]> {
  const state = stateOf(...texts);
  const newer = await page(newerSchema, state);
  const older = await page(textDocumentSchema, state);
  change(newer);
  share(newer, older);
  return [newer, older];
}

const shiny = (text = 'new', hue = 7): PmNode =>
  newerSchema.nodes.shiny!.create({ hue }, newerSchema.text(text));

describe('what a page cannot draw', () => {
  it('shows a newer object in the line where it stands, and sends nothing', async () => {
    const [, older] = await beside(['We pay today.'], (newer) => insert(newer, 7, shiny()));
    const line = older.view.state.doc.child(0);
    expect(line.content.content.map((node) => node.text ?? node.type.name)).toEqual([
      'We pay',
      UNDRAWN_INLINE,
      ' today.',
    ]);
    expect(older.view.dom.textContent).toContain("Content this page can't show");
    expect(older.told.map(([name]) => name)).toEqual(['shiny']);
    expect(older.sent).toEqual([]);
  });

  it('leaves it between its words while they are written', async () => {
    const [newer, older] = await beside(['We pay today.'], (page) => insert(page, 7, shiny()));
    type(older, 14, ' Or not.');
    type(older, 1, 'Now ');
    older.view.dispatch(
      older.view.state.tr.addMark(1, 20, textDocumentSchema.marks.bold!.create({ value: true })),
    );
    share(older, newer);
    const line = newer.view.state.doc.child(0);
    expect(line.textContent).toBe('Now We paynew today Or not..');
    expect(line.content.content.filter((node) => node.type.name === 'shiny')).toHaveLength(1);
    expect(xml(newer)).toContain('<shiny hue="7">new</shiny>');
    expect(xml(newer)).toBe(xml(older));
  });

  it('takes it along whole when its paragraph is split before it', async () => {
    const [newer, older] = await beside(['We pay today.'], (page) => insert(page, 7, shiny('two')));
    older.view.dispatch(
      older.view.state.tr.setSelection(TextSelection.create(older.view.state.doc, 4)),
    );
    splitBlock(older.view.state, older.view.dispatch);
    share(older, newer);
    expect(blocks(newer.view.state.doc)).toEqual(['paragraph:We ', 'paragraph:paytwo today.']);
    expect(newer.view.state.doc.child(1).child(1).attrs.hue).toBe(7);
    // It stands in for the copy from now on: a change beside it leaves that alone too.
    type(older, 6, 'would ');
    share(older, newer);
    expect(newer.view.state.doc.child(1).textContent).toBe('would paytwo today.');
  });

  it('keeps it through a change that makes its stand-in anew', async () => {
    const [newer, older] = await beside(['We pay today.'], (page) => insert(page, 7, shiny()));
    const { state } = older.view;
    older.view.dispatch(state.tr.setNodeMarkup(7, undefined, {}).insertText('Yes. ', 1));
    share(older, newer);
    expect(newer.view.state.doc.child(0).textContent).toBe('Yes. We paynew today.');
    expect(newer.view.state.doc.child(0).child(1).attrs.hue).toBe(7);
  });

  it('takes it away when a person takes its stand-in away, and with what holds it', async () => {
    const [newer, older] = await beside(['One', 'Two'], (page) => insert(page, 2, shiny()));
    older.view.dispatch(older.view.state.tr.delete(2, 3));
    share(older, newer);
    expect(xml(newer)).not.toContain('shiny');
    expect(blocks(newer.view.state.doc)).toEqual(['paragraph:One', 'paragraph:Two']);
  });

  it('shows a newer block where it stands, and leaves it while the writing round it changes', async () => {
    const { gallery, paragraph: line } = newerSchema.nodes;
    const [newer, older] = await beside(['One', 'Two'], (page) =>
      insert(page, 5, gallery!.create(null, line!.create(null, newerSchema.text('A picture')))),
    );
    expect(blocks(older.view.state.doc)).toEqual([
      'paragraph:One',
      `${UNDRAWN_BLOCK}:`,
      'paragraph:Two',
    ]);
    type(older, 4, ' more');
    older.view.dispatch(
      older.view.state.tr.addMark(
        1,
        older.view.state.doc.content.size - 1,
        textDocumentSchema.marks.bold!.create({ value: true }),
      ),
    );
    older.view.dispatch(older.view.state.tr.delete(0, 10));
    share(older, newer);
    expect(blocks(newer.view.state.doc)).toEqual(['gallery:A picture', 'paragraph:Two']);
    expect(older.told.map(([name]) => name)).toEqual(['gallery']);
  });

  it('draws a text without the mark it does not know, which stays through typing and formatting', async () => {
    const sparkle = newerSchema.marks.sparkle!.create({ size: 3 });
    const [newer, older] = await beside(['We pay today.'], (page) =>
      page.view.dispatch(page.view.state.tr.addMark(4, 7, sparkle)),
    );
    expect(older.view.state.doc.textContent).toBe('We pay today.');
    expect(older.told.map(([name]) => name)).toEqual(['sparkle']);
    expect(older.sent).toEqual([]);
    type(older, 1, 'Oh. ');
    older.view.dispatch(
      older.view.state.tr.setSelection(TextSelection.create(older.view.state.doc, 1, 10)),
    );
    toggleMark(textDocumentSchema.marks.bold!, { value: true })(
      older.view.state,
      older.view.dispatch,
    );
    toggleMark(textDocumentSchema.marks.bold!)(older.view.state, older.view.dispatch);
    share(older, newer);
    const kept: string[] = [];
    newer.view.state.doc.descendants((node) => {
      if (node.marks.some((mark) => mark.eq(sparkle))) kept.push(node.text!);
    });
    expect(newer.view.state.doc.textContent).toBe('Oh. We pay today.');
    expect(kept.join('')).toBe('pay');
  });

  it('keeps an attribute it does not know on a paragraph that is written in', async () => {
    const [newer, older] = await beside(['We pay today.'], (page) =>
      page.view.dispatch(page.view.state.tr.setNodeAttribute(0, 'glow', 'warm')),
    );
    type(older, 1, 'Oh. ');
    share(older, newer);
    expect(newer.view.state.doc.child(0).attrs.glow).toBe('warm');
    expect(newer.view.state.doc.textContent).toBe('Oh. We pay today.');
  });

  it('draws it once it can', async () => {
    const state = stateOf('One');
    const here = await page(textDocumentSchema, state, (doc) =>
      TextDocumentState.body(doc).insert(1, [new Y.XmlElement('table')]),
    );
    expect(blocks(here.view.state.doc)).toEqual(['paragraph:One', `${UNDRAWN_BLOCK}:`]);
    here.doc.transact(() => {
      const [row, cell] = [new Y.XmlElement('table_row'), new Y.XmlElement('table_cell')];
      cell.insert(0, [new Y.XmlElement('paragraph')]);
      row.insert(0, [cell]);
      (TextDocumentState.body(here.doc).get(1) as Y.XmlElement).insert(0, [row]);
    }, ROOM);
    expect(blocks(here.view.state.doc)).toEqual(['paragraph:One', 'table:']);
    expect(here.sent).toEqual([]);
  });

  const element = (name: string): Y.XmlElement => new Y.XmlElement(name);
  const first = (doc: Y.Doc): Y.XmlElement => TextDocumentState.body(doc).get(0) as Y.XmlElement;
  const words = (doc: Y.Doc): Y.XmlText => first(doc).get(0) as Y.XmlText;
  const BROKEN: [string, (doc: Y.Doc) => void][] = [
    [
      'a section break inside a paragraph',
      (doc) => first(doc).insert(1, [element('section_break')]),
    ],
    [
      'a mark that lacks what it needs',
      (doc) => words(doc).format(0, 3, { format_change: { id: 'a' } }),
    ],
    ['a mark that no build has', (doc) => words(doc).format(0, 3, { nosuchmark: {} })],
    ['an object in the text itself', (doc) => words(doc).insertEmbed(3, { a: 1 })],
    ['an element named as text', (doc) => first(doc).insert(1, [element('text')])],
    [
      'a hook in the body',
      (doc) => TextDocumentState.body(doc).insert(1, [new Y.XmlHook('x') as never]),
    ],
    ['a hook in a paragraph', (doc) => first(doc).insert(1, [new Y.XmlHook('x') as never])],
    [
      'a text in the body',
      (doc) => TextDocumentState.body(doc).insert(1, [new Y.XmlText('loose')]),
    ],
    ['a table without a row', (doc) => TextDocumentState.body(doc).insert(1, [element('table')])],
    [
      'a row outside a table',
      (doc) => TextDocumentState.body(doc).insert(1, [element('table_row')]),
    ],
    ['a paragraph in a paragraph', (doc) => first(doc).insert(1, [element('paragraph')])],
  ];
  it.each(BROKEN)(
    'opens a document that holds %s, and can be written in beside it',
    async (_, change) => {
      const here = await page(textDocumentSchema, stateOf('We pay today.', 'Signed.'), change);
      expect(here.sent).toEqual([]);
      expect(here.told.length).toBeLessThanOrEqual(1);
      const before = xml(here);
      const end = here.view.state.doc.content.size - 1;
      type(here, end, ' Both of us.');
      type(here, 1, 'Now ');
      expect(xml(here).replace('Now ', '').replace(' Both of us.', '')).toBe(before);
      expect(here.view.state.doc.textContent.replaceAll('\ufffc', '')).toMatch(
        /^Now We pay today\./,
      );
    },
  );

  it('shows an empty paragraph in a cell that two people emptied together', async () => {
    const state = stateOf('One');
    const table = (page: Page): void => {
      const { table, table_row: row, table_cell: cell, paragraph: line } = textDocumentSchema.nodes;
      const words = ['a', 'b'].map((text) => line!.create(null, textDocumentSchema.text(text)));
      insert(page, 0, table!.create(null, row!.create(null, cell!.create(null, words))));
    };
    const [ada, ben] = [
      await page(textDocumentSchema, state),
      await page(textDocumentSchema, state),
    ];
    table(ada);
    share(ada, ben);
    ada.view.dispatch(ada.view.state.tr.delete(3, 6));
    ben.view.dispatch(ben.view.state.tr.delete(6, 9));
    ada.sent.length = ben.sent.length = 0;
    share(ada, ben);
    share(ben, ada);
    expect(xml(ada)).toMatch(/<table_cell[^>]*><\/table_cell>/);
    for (const here of [ada, ben]) {
      expect(here.view.state.doc.child(0).firstChild!.firstChild!.childCount).toBe(1);
      expect(here.sent).toEqual([]);
      expect(here.told).toEqual([]);
    }
    type(ada, 4, 'c');
    share(ada, ben);
    expect(ben.view.state.doc.child(0).textContent).toBe('c');
    expect(xml(ben)).toBe(xml(ada));
  });

  it('shows nothing of a table whose rows two people took away together', async () => {
    const here = await page(textDocumentSchema, stateOf('One'), (doc) =>
      TextDocumentState.body(doc).insert(1, [element('table')]),
    );
    expect(blocks(here.view.state.doc)).toEqual(['paragraph:One', UNDRAWN_BLOCK + ':']);
    expect(here.view.dom.textContent).toBe('One');
  });

  it('shows a paragraph as it reads round what is out of its place', async () => {
    const here = await page(textDocumentSchema, stateOf('We pay today.'), (doc) =>
      first(doc).insert(1, [element('section_break')]),
    );
    expect(blocks(here.view.state.doc)).toEqual(['paragraph:We pay today.']);
    expect(here.view.state.doc.child(0).lastChild!.type.name).toBe(UNDRAWN_INLINE);
  });

  it('tells of each thing once', () => {
    const report = undrawnReporter();
    report('shiny', new RangeError('Unknown node type: shiny'));
    report('shiny', new RangeError('Unknown node type: shiny'));
    report('sparkle', 'x');
    expect(warned).toEqual([
      [
        '[text-document] cannot draw',
        { name: 'shiny', why: 'RangeError: Unknown node type: shiny' },
      ],
      ['[text-document] cannot draw', { name: 'sparkle', why: 'x' }],
    ]);
  });
});

describe('what nobody touched', () => {
  it('stands as it was between two changes made at once, though its text lies in two pieces', async () => {
    // A settled suggestion that joined two paragraphs leaves the words of the second beside those of the first.
    const settled = TextDocumentState.load([stateOf('one', 'two', 'three')]);
    (TextDocumentState.body(settled).get(1) as Y.XmlElement).push([new Y.XmlText(' and a half')]);
    const at = await page(textDocumentSchema, Y.encodeStateAsUpdate(settled));
    const middle = TextDocumentState.body(at.doc).get(1) as Y.XmlElement;
    const pieces = middle.toArray();
    const last = at.view.state.doc.content.size - 1;
    at.view.dispatch(at.view.state.tr.insertText('!', last).insertText('A ', 1));
    expect(blocks(at.view.state.doc)).toEqual([
      'paragraph:A one',
      'paragraph:two and a half',
      'paragraph:three!',
    ]);
    expect(TextDocumentState.body(at.doc).get(1)).toBe(middle);
    expect(middle.toArray().map((piece, at) => piece === pieces[at])).toEqual([true, true]);
    expect(at.sent.flatMap((update) => [...Y.decodeUpdate(update).ds.clients.keys()])).toEqual([]);
  });
});
