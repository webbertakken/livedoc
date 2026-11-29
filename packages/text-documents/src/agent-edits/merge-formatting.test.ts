import { describe, expect, it } from 'vitest';
import { writeMarkdown } from '../exports/markdown';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { LiveThreads } from '../live/live-threads';
import type { Block, Paragraph } from '../model/blocks';
import type { ParagraphProps } from '../model/props';
import type { Style } from '../model/styles';
import type { TextDocument } from '../model/text-document';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '../versions/undo-step';
import { mergeFileText, type FileMergeInput } from './file-merge';
import { mergeProperty } from './merge-formatting';
import { revertTextChangeset } from './revert';

// docs/specs/027-repositories/native-files.md "A text document", both moved: formatting merged one property at a
// time, styles by name, lists by what the paragraphs share; what both changed differently stays LiveDoc's, noted.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const AUTHOR = { key: 'k1', name: 'Ada', colour: '#123456' };

function merge(
  base: TextDocument | null,
  ours: TextDocument | readonly Uint8Array[],
  file: TextDocument,
  more: Partial<FileMergeInput> = {},
) {
  let n = 0;
  const state = Array.isArray(ours)
    ? (ours as Uint8Array[])
    : [TextDocumentState.fromDocument(ours as TextDocument)];
  const result = mergeFileText({
    state,
    format: 'odf',
    base,
    file,
    path: 'docs/Plan.fodt',
    author: AUTHOR,
    now: 1_000,
    newId: () => `id${++n}`,
    ...more,
  });
  const after = result.update ? [...state, result.update] : [...state];
  const model = readLiveDocument(TextDocumentState.load(after), 'odf');
  return { result, after, model, text: writeMarkdown(model).trim() };
}

const md = (base: string | null, ours: string, file: string) =>
  merge(base === null ? null : modelOf(base), modelOf(ours), modelOf(file));

const notesOf = (state: readonly Uint8Array[]) =>
  LiveThreads.read(TextDocumentState.load(state)).map((t) => [t.quote, t.comments[0]!.text]);

const paragraphsOf = (model: TextDocument) =>
  model.body.filter((b): b is Paragraph => b.type === 'paragraph');

/** The model with its `n`th block (from 0) changed. */
const withBlock = (model: TextDocument, n: number, change: (p: Paragraph) => Block) => ({
  ...model,
  body: model.body.map((b, i) => (i === n && b.type === 'paragraph' ? change(b) : b)),
});
const aligned = (model: TextDocument, n: number, props: ParagraphProps) =>
  withBlock(model, n, (p) => ({ ...p, props: { ...p.props, ...props } }));
const restyled = (model: TextDocument, name: string, change: (s: Style) => Style) => ({
  ...model,
  styles: model.styles.map((s) => (s.name === name ? change(s) : s)),
});
const sized = (size: number) => (s: Style) => ({ ...s, text: { ...s.text, size } });
const styleNamed = (model: TextDocument, name: string) => model.styles.find((s) => s.name === name);

describe('mergeProperty', () => {
  it.each([
    ['a', 'a', 'a', 'keep'],
    ['a', 'b', 'a', 'keep'],
    ['a', 'a', 'b', 'take'],
    ['a', 'b', 'b', 'keep'],
    ['a', 'b', 'c', 'conflict'],
  ] as const)('base %s, ours %s, file %s: %s', (base, ours, file, merged) => {
    expect(mergeProperty(base, ours, file)).toBe(merged);
  });
});

describe('mergeFileText formatting', () => {
  it('takes a paragraph style only the file changed, keeping LiveDoc’s text change', () => {
    const { text, result } = md('One.\n\nTwo.', 'One.\n\nTwo, edited.', '# One.\n\nTwo.');
    expect(text).toBe('# One.\n\nTwo, edited.');
    expect(result.results).toEqual(['merged ¶1']);
    expect(result.conflicts).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('keeps formatting only LiveDoc changed, and takes the same change on both once', () => {
    expect(md('One.', '**One**.', 'One.').result.update).toBeNull();
    const both = md('One.', '**One**.', '**One**.');
    expect(both.text).toBe('**One**.');
    expect(both.result.update).toBeNull();
  });

  it('takes each mark on its own: LiveDoc’s bold and the file’s italic both stand', () => {
    expect(md('Hello world.', '**Hello** world.', '*Hello* world.').text).toBe(
      '***Hello*** world.',
    );
  });

  it('takes a link and a mark the file removed', () => {
    expect(
      md('Hello **world**.', 'Hello **world**.', '[Hello](https://a.example) world.').text,
    ).toBe('[Hello](<https://a.example>) world.');
  });

  it('writes the file’s inserted text in its own formatting', () => {
    const { text } = md(
      'Hello world.\n\nEnd.',
      'Hello world.\n\nEnd, here.',
      'Hello **big** world.\n\nEnd.',
    );
    expect(text).toBe('Hello **big** world.\n\nEnd, here.');
  });

  it('carries an added paragraph’s style, list place and marks', () => {
    const { text, model } = md(
      '# Title\n\nBody.',
      '# Title\n\nBody, edited.',
      '# Title\n\nBody.\n\n- An *item*.',
    );
    expect(text).toBe('# Title\n\nBody, edited.\n\n- An *item*.');
    expect(Object.keys(model.lists)).toHaveLength(1);
  });

  it('joins the list a paragraph’s neighbours share with LiveDoc, though the file names it otherwise', () => {
    const base = modelOf('- A\n- B');
    const renamed = (m: TextDocument): TextDocument => ({
      ...m,
      lists: { L9: m.lists.L1! },
      body: m.body.map((b) =>
        b.type === 'paragraph' && b.list ? { ...b, list: { ...b.list, id: 'L9' } } : b,
      ),
    });
    const { model, text } = merge(
      base,
      modelOf('- A\n- B, edited'),
      renamed(modelOf('- A\n- B\n- C')),
    );
    expect(text).toBe('- A\n- B, edited\n- C');
    expect(Object.keys(model.lists)).toEqual(['L1']);
    expect(paragraphsOf(model).map((p) => p.list?.id)).toEqual(['L1', 'L1', 'L1']);
  });

  it('adds a list LiveDoc holds nothing of, under an id of its own', () => {
    const ours = { ...modelOf('One.\n\nTwo.'), lists: { L1: modelOf('1. x').lists.L1! } };
    const { model, text } = merge(modelOf('One.\n\nTwo.'), ours, modelOf('- One.\n\nTwo.'));
    expect(text).toBe('- One.\n\nTwo.');
    expect(Object.keys(model.lists)).toEqual(['L1', 'L1-2']);
  });

  it('takes a paragraph’s own formatting property by property', () => {
    const base = modelOf('One.\n\nTwo.');
    const ours = aligned(base, 0, { spaceAfter: 12 });
    const file = aligned(base, 0, { align: 'center' });
    const { model, result } = merge(base, ours, file);
    expect(paragraphsOf(model)[0]!.props).toEqual({ spaceAfter: 12, align: 'center' });
    expect(result.results).toEqual(['merged ¶1']);
  });

  it('keeps LiveDoc’s where both changed one property, noting the file’s once', () => {
    const base = modelOf('One.\n\nTwo.');
    const first = merge(
      base,
      aligned(base, 1, { align: 'end' }),
      aligned(base, 1, { align: 'center' }),
    );
    expect(paragraphsOf(first.model)[1]!.props.align).toBe('end');
    expect(first.result.conflicts).toEqual([{ paragraph: 2, kind: 'formatting' }]);
    expect(notesOf(first.after)).toEqual([
      ['Two.', 'Not applied from docs/Plan.fodt: formatting: align center'],
    ]);
    const again = merge(base, first.after, aligned(base, 1, { align: 'center' }));
    expect(again.result.conflicts).toEqual([{ paragraph: 2, kind: 'formatting' }]);
    expect(again.result.threads).toEqual([]);
  });

  it('notes a character clash with its mark, the file’s value and the stretch it covers', () => {
    const { result, after, text } = md(
      'Hello [world](https://a.example) here.',
      'Hello [world](https://b.example) here.',
      'Hello [world](https://c.example) here.',
    );
    expect(text).toBe('Hello [world](<https://b.example>) here.');
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'formatting' }]);
    expect(notesOf(after)[0]![1]).toBe(
      'Not applied from docs/Plan.fodt: formatting: link https://c.example at "world"',
    );
  });

  it('notes a style both changed with the style’s name', () => {
    const base = modelOf('One.');
    const { after } = merge(base, modelOf('# One.'), modelOf('## One.'));
    expect(notesOf(after)[0]![1]).toBe(
      'Not applied from docs/Plan.fodt: formatting: style "Heading 2"',
    );
  });

  it('notes the same words on two paragraphs, once each', () => {
    const base = modelOf('One.\n\nTwo.');
    const both = (m: TextDocument, align: ParagraphProps['align']) =>
      aligned(aligned(m, 0, { align }), 1, { align });
    const { after } = merge(base, both(base, 'end'), both(base, 'center'));
    expect(notesOf(after)).toHaveLength(2);
  });

  it('carries a loop of parents once, the parent closing it dropped', () => {
    const base = modelOf('One.');
    const style = (id: string, parent: string): Style => ({
      id,
      name: id,
      family: 'paragraph',
      parent,
      paragraph: {},
      text: { bold: true },
    });
    const file = withBlock(
      { ...base, styles: [...base.styles, style('A', 'B'), style('B', 'A')] },
      0,
      (p) => ({ ...p, style: 'A' }),
    );
    const { model, result } = merge(base, base, file);
    expect(styleNamed(model, 'A')!.parent).toBe('B');
    expect(styleNamed(model, 'B')!.parent).toBeUndefined();
    expect(result.results).toEqual(['added style "B"', 'added style "A"', 'merged ¶1']);
  });

  it('notes a style both added under one name, meaning otherwise', () => {
    const base = modelOf('One.');
    const quote = (italic: boolean): Style => ({
      id: 'Quote',
      name: 'Quote',
      family: 'paragraph',
      paragraph: {},
      text: { italic },
    });
    const using = (italic: boolean) =>
      withBlock({ ...base, styles: [...base.styles, quote(italic)] }, 0, (p) => ({
        ...p,
        style: 'Quote',
      }));
    const { result } = merge(base, using(true), using(false));
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'formatting' }]);
    expect(merge(base, using(true), using(true)).result.update).toBeNull();
  });

  it('carries no list for a list place naming a list the file lacks, nor a character style it lacks', () => {
    const base = modelOf('One.');
    const file = withBlock({ ...base, lists: {} }, 0, (p) => ({
      ...p,
      list: { id: 'L7', level: 0 },
      inlines: p.inlines.map((i) => (i.type === 'run' ? { ...i, style: 'Missing' } : i)),
    }));
    const { model } = merge(base, base, file);
    expect(paragraphsOf(model)[0]!.list).toBeUndefined();
    expect(Object.keys(model.lists)).toEqual([]);
  });

  it('takes a style only the file changed, by its name', () => {
    const base = modelOf('# Title\n\nBody.');
    const { model, result } = merge(
      base,
      modelOf('# Title\n\nBody, edited.'),
      restyled(base, 'Heading 1', sized(30)),
    );
    expect(styleNamed(model, 'Heading 1')!.text.size).toBe(30);
    expect(result.results).toEqual(['updated style "Heading 1"']);
  });

  it('keeps a style LiveDoc changed, and notes one both changed on its first paragraph', () => {
    const base = modelOf('Body.\n\n# Title');
    const kept = merge(base, restyled(base, 'Heading 1', sized(27)), base);
    expect(kept.result.update).toBeNull();
    const both = merge(
      base,
      restyled(base, 'Heading 1', sized(27)),
      restyled(base, 'Heading 1', sized(30)),
    );
    expect(styleNamed(both.model, 'Heading 1')!.text.size).toBe(27);
    expect(both.result.conflicts).toEqual([{ paragraph: 2, kind: 'formatting' }]);
    expect(notesOf(both.after)).toEqual([
      ['Title', 'Not applied from docs/Plan.fodt: the style Heading 1: size 30'],
    ]);
  });

  it('adds a style the file’s paragraph uses that LiveDoc lacks, its parent by name', () => {
    const base = modelOf('One.\n\nTwo.');
    const quote: Style = {
      id: 'Quote',
      name: 'Quote',
      family: 'paragraph',
      parent: 'Standard',
      paragraph: { indentStart: 36 },
      text: { italic: true },
    };
    const file = withBlock({ ...base, styles: [...base.styles, quote] }, 1, (p) => ({
      ...p,
      style: 'Quote',
    }));
    const { model, result } = merge(base, modelOf('One, edited.\n\nTwo.'), file);
    expect(styleNamed(model, 'Quote')).toMatchObject({
      parent: 'Standard',
      text: { italic: true },
    });
    expect(paragraphsOf(model)[1]!.style).toBe('Quote');
    expect(result.results).toEqual(['added style "Quote"', 'merged ¶2']);
  });

  it('adds a style under an id of its own when LiveDoc’s holds that id under another name', () => {
    const base = modelOf('One.');
    const clash: Style = { id: 'Title', name: 'Big', family: 'paragraph', paragraph: {}, text: {} };
    const file = withBlock({ ...base, styles: [...base.styles, clash] }, 0, (p) => ({
      ...p,
      style: 'Title',
    }));
    const { model } = merge(base, base, file);
    expect(styleNamed(model, 'Big')!.id).toBe('Title-2');
    expect(paragraphsOf(model)[0]!.style).toBe('Title-2');
  });

  it('takes a change of the default formatting as a change of the styles it reaches', () => {
    const base = modelOf('One.');
    const file = { ...base, defaults: { ...base.defaults, text: { font: 'Inter', size: 12 } } };
    const { model, result } = merge(base, base, file);
    expect(styleNamed(model, 'Normal text')!.text).toMatchObject({ font: 'Inter', size: 12 });
    expect(result.results).toEqual(['updated style "Normal text"']);
    // Merged again with LiveDoc as the base, the file means what LiveDoc does.
    expect(merge(model, model, file).result.update).toBeNull();
  });

  it('notes default formatting both changed on the first paragraph using a style it reaches', () => {
    const base = modelOf('One.');
    const font = (font: string) => ({ ...base, defaults: { ...base.defaults, text: { font } } });
    const { result, after } = merge(base, font('Inter'), font('Lato'));
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'formatting' }]);
    expect(notesOf(after)).toEqual([
      ['One.', 'Not applied from docs/Plan.fodt: the style Normal text: font Lato'],
    ]);
  });

  it('lists formatting the file gave a paragraph LiveDoc removed', () => {
    const { text, result } = md(
      'One.\n\nTwo.\n\nThree.',
      'One.\n\nThree.',
      'One.\n\n**Two**.\n\nThree.',
    );
    expect(text).toBe('One.\n\nThree.');
    expect(result.unapplied).toEqual([{ kind: 'formatting', paragraph: 2 }]);
  });

  it('lists formatting, applying none, without a base', () => {
    const { text, result } = md(null, 'One.', '**One**.');
    expect(text).toBe('One.');
    expect(result.unapplied).toEqual([{ kind: 'formatting', paragraph: 1 }]);
  });

  it('is undone by its revert, styles and all', () => {
    const base = modelOf('# Title\n\nBody.');
    const { result, after } = merge(
      base,
      base,
      restyled(modelOf('## Title\n\n**Body**.'), 'Heading 1', sized(30)),
    );
    const revert = revertTextChangeset(after, UndoSteps.encode(result.step), result.threads)!;
    const model = readLiveDocument(TextDocumentState.load([...after, revert]), 'odf');
    expect(writeMarkdown(model).trim()).toBe('# Title\n\nBody.');
  });
});
