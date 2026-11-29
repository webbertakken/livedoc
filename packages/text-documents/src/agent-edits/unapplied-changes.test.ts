import { describe, expect, it } from 'vitest';
import { readMarkdownImport } from '../imports/markdown';
import type { Inline, Paragraph } from '../model/blocks';
import type { TextDocument } from '../model/text-document';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { kindOfElement, unappliedChanges } from './unapplied-changes';

// docs/specs/027-repositories/native-files.md "A text document", both moved: every change of the file from its base
// that is not text is one item, named by its kind and the file's paragraph where it has one.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const docOf = (model: TextDocument) =>
  TextDocumentState.load([TextDocumentState.fromDocument(model)]);
const changes = (base: TextDocument, file: TextDocument) =>
  unappliedChanges(docOf(base), docOf(file), 'odf');

const BASE = modelOf('# Plan\n\nHello world.\n\nEnd.');

/** BASE with its second paragraph's inlines replaced. */
const withInlines = (inlines: readonly Inline[]): TextDocument => ({
  ...BASE,
  body: BASE.body.map((b, i) => (i === 1 ? { ...(b as Paragraph), inlines } : b)),
});
const run = (text: string): Inline => ({ type: 'run', text, props: {} });
const field: Inline = { type: 'field', field: 'page-number', text: '1', props: {} };

describe('unappliedChanges', () => {
  it('lists nothing for the same file, or one changed only in its text', () => {
    expect(changes(BASE, BASE)).toEqual([]);
    expect(changes(BASE, modelOf('# Plan\n\nHello there, world.\n\nEnd.\n\nMore.'))).toEqual([]);
  });

  it('lists a paragraph’s style and its characters’ formatting', () => {
    expect(changes(BASE, modelOf('## Plan\n\nHello *world*.\n\nEnd.'))).toEqual([
      { kind: 'formatting', paragraph: 1 },
      { kind: 'formatting', paragraph: 2 },
    ]);
  });

  it('lists added text formatted unlike the text before it', () => {
    expect(changes(BASE, modelOf('# Plan\n\nHello world **again**.\n\nEnd.'))).toEqual([
      { kind: 'formatting', paragraph: 2 },
    ]);
  });

  it('lists an added paragraph that carries formatting the merge would not give it', () => {
    expect(changes(BASE, modelOf('# Plan\n\nHello world.\n\nEnd.\n\n**Bold** end.'))).toEqual([
      { kind: 'formatting', paragraph: 4 },
    ]);
    expect(changes(BASE, modelOf('# Plan\n\nHello world.\n\nEnd.\n\n## A heading'))).toEqual([
      { kind: 'formatting', paragraph: 4 },
    ]);
  });

  it('lists objects added, removed or changed between words, by kind', () => {
    expect(changes(BASE, withInlines([run('Hello '), field, run('world.')]))).toEqual([
      { kind: 'a field', paragraph: 2 },
    ]);
    const held = withInlines([run('Hello '), field, run('world.')]);
    expect(changes(held, BASE)).toEqual([{ kind: 'a field', paragraph: 2 }]);
    expect(
      changes(held, withInlines([run('Hello '), { ...field, field: 'page-count' }, run('world.')])),
    ).toEqual([{ kind: 'a field', paragraph: 2 }]);
  });

  it('lists the objects of a removed paragraph, and of an added one', () => {
    const held = withInlines([run('Hello '), field]);
    expect(changes(held, modelOf('# Plan\n\nEnd.'))).toEqual([{ kind: 'a field' }]);
    const added: TextDocument = {
      ...BASE,
      body: [...BASE.body, { ...(BASE.body[2] as Paragraph), inlines: [field] }],
    };
    expect(changes(BASE, added)).toEqual([{ kind: 'a field', paragraph: 4 }]);
  });

  it('lists a table added, removed or changed, at its first paragraph', () => {
    const table = modelOf('# Plan\n\n| A |\n| --- |\n| 1 |\n\nHello world.\n\nEnd.');
    expect(changes(BASE, table)).toEqual([{ kind: 'a table', paragraph: 2 }]);
    expect(changes(table, BASE)).toEqual([{ kind: 'a table' }]);
    expect(
      changes(table, modelOf('# Plan\n\n| A |\n| --- |\n| 2 |\n\nHello world.\n\nEnd.')),
    ).toEqual([{ kind: 'a table', paragraph: 2 }]);
  });

  it('numbers paragraphs after a table as the views do, its cells counted', () => {
    const table = modelOf('| A |\n| --- |\n| 1 |\n\nHello.');
    expect(changes(table, modelOf('| A |\n| --- |\n| 1 |\n\n## Hello.'))).toEqual([
      { kind: 'formatting', paragraph: 3 },
    ]);
  });

  it('lists the document’s own changes once each', () => {
    const file: TextDocument = {
      ...withInlines([
        { type: 'comment', edge: 'start', id: 'c1', props: {} },
        run('Hello world.'),
        { type: 'comment', edge: 'end', id: 'c1', props: {} },
      ]),
      metadata: { ...BASE.metadata, title: 'Another', modified: '2030-01-01T00:00:00Z' },
      section: { ...BASE.section, setup: { ...BASE.section.setup, width: 1 } },
      watermark: { kind: 'text', text: 'DRAFT' } as unknown as TextDocument['watermark'],
      styles: BASE.styles.map((st) => ({ ...st, text: { ...st.text, size: 30 } })),
      comments: [
        {
          id: 'c1',
          resolved: false,
          comments: [{ id: 'm1', text: 'Hi', author: { name: 'Ada' } }],
        },
      ],
    };
    expect(changes(BASE, file).map((c) => c.kind)).toEqual([
      'formatting',
      'page setup',
      'a watermark',
      'a comment',
      'document properties',
    ]);
  });

  it('never lists who saved the file or when', () => {
    const file: TextDocument = {
      ...BASE,
      metadata: { ...BASE.metadata, lastModifiedBy: 'Bo', modified: '2030-01-01T00:00:00Z' },
    };
    expect(changes(BASE, file)).toEqual([]);
  });

  it('names each element by its kind', () => {
    expect(
      [
        'table',
        'section_break',
        'table_of_contents',
        'picture',
        'equation',
        'field',
        'footnote',
        'bookmark',
        'kept_inline',
      ].map(kindOfElement),
    ).toEqual([
      'a table',
      'a section',
      'a table of contents',
      'a picture',
      'an equation',
      'a field',
      'a note',
      'a bookmark',
      'an element',
    ]);
  });

  it('lists a header or footer, a note and another tab changed, each once', () => {
    const para = (text: string): Paragraph => ({
      ...(BASE.body[2] as Paragraph),
      inlines: [run(text)],
    });
    const withHeader = (text: string): TextDocument => ({
      ...BASE,
      section: { ...BASE.section, headers: { header: { default: { blocks: [para(text)] } } } },
    });
    expect(changes(withHeader('Draft'), withHeader('Final'))).toEqual([
      { kind: 'a header or footer' },
    ]);
    const withNote = (text: string): TextDocument =>
      withInlines([
        run('Hello'),
        { type: 'note', blocks: [para(text)], props: {} },
        run(' world.'),
      ]);
    expect(changes(withNote('A source.'), withNote('Another source.'))).toEqual([
      { kind: 'a note' },
    ]);
    const table = modelOf('| A |\n| --- |\n| 1 |').body;
    const withTab = (text: string): TextDocument => ({
      ...BASE,
      tabs: {
        first: { id: 't.0', name: 'One' },
        more: [
          {
            id: 't.1',
            name: 'Two',
            depth: 0,
            body: [para(text), ...table, { type: 'kept', name: 'x', xml: { xml: '<x/>', ns: {} } }],
          },
        ],
      } as unknown as TextDocument['tabs'],
    });
    expect(changes(withTab('Words'), withTab('Other words'))).toEqual([{ kind: 'a document tab' }]);
  });

  it('reads a style by what it gives, its parents read once though they loop', () => {
    const looping: TextDocument = {
      ...BASE,
      styles: BASE.styles.map((st, i) => (i === 0 ? { ...st, parent: st.id } : st)),
    };
    expect(changes(looping, looping)).toEqual([]);
  });

  it('reads a bullet by its kind, as an office app may draw it with another character', () => {
    const listed = modelOf('- one\n- two');
    const [id] = Object.keys(listed.lists);
    const redrawn: TextDocument = {
      ...listed,
      lists: {
        [id!]: {
          levels: listed.lists[id!]!.levels.map((l) =>
            l.kind === 'bullet' ? { ...l, bullet: '\uF0B7' } : l,
          ),
        },
      },
    };
    expect(changes(listed, redrawn)).toEqual([]);
    const numbered = modelOf('1. one\n2. two');
    expect(changes(listed, numbered).map((c) => c.kind)).toEqual(['formatting', 'formatting']);
  });
});
