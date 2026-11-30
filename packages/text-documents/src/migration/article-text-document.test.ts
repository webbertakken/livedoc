import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { ArticleBlock, ArticleFlow } from '@livedoc/document';
import { readTextDocumentFile, writeTextDocumentFile } from '../files';
import { readLiveDocument } from '../live/live-read';
import { TextDocumentState } from '../text-document-state';
import { writeLiveDocument } from '../live/live-write';
import { Paragraph, type Run } from '../model/blocks';
import { CodeBlocks } from '../model/code-blocks';
import { HORIZONTAL_LINE } from '../model/horizontal-line';
import { LINK_COLOUR } from '../model/link-look';
import { Styles } from '../model/styles';
import type { TextDocument } from '../model/text-document';
import {
  QUOTE_STYLE,
  articleTextDocument,
  articleWritingDigest,
  liveWritingDigest,
  sameWriting,
  textDocumentWritingDigest,
} from './article-text-document';

// docs/specs/034-text-documents/migration.md "Articles": the map, and the check the run reads back.

const ACCENT = '#1a56b8';
let n = 0;
const id = () => `b${++n}`;
const para = (text: string, extra: Partial<ArticleBlock> = {}): ArticleBlock =>
  ({ id: id(), type: 'paragraph', runs: [{ text }], ...extra }) as ArticleBlock;
const item = (
  list: 'bullet' | 'numbered' | 'todo',
  text: string,
  extra: { level?: number; checked?: true } = {},
): ArticleBlock => ({ id: id(), type: 'list', list, runs: [{ text }], ...extra });

const mapped = (flow: ArticleFlow, title = 'Brief'): TextDocument => {
  const out = articleTextDocument(flow, { title, accent: ACCENT });
  if (!out.ok) throw new Error(out.check);
  return out.document;
};

const styleName = (doc: TextDocument, p: Paragraph) =>
  doc.styles.find((s) => s.id === p.style)?.name;
const paragraphs = (doc: TextDocument) =>
  doc.body.filter((b): b is Paragraph => b.type === 'paragraph');

const RICH: ArticleFlow = {
  style: { look: 'report', margins: 'wide', pageNumbers: true, accent: '#aa3300' },
  blocks: [
    para('FreshBox Tonight', { style: 'title' }),
    para('Dinner in two hours', { style: 'subtitle' }),
    para('The problem', { style: 'h1' }),
    {
      id: id(),
      type: 'paragraph',
      align: 'justify',
      runs: [
        { text: 'Busy ', b: true },
        { text: 'couples', i: true, u: true },
        { text: ' plan', s: true, color: '#ff0000', hl: '#ffff00' },
        { text: ' on', sup: true },
        { text: ' Sunday', sub: true },
        { text: ' see ', code: true },
        { text: 'the site', href: 'https://example.com' },
        { text: '\nnext line', href: 'javascript:alert(1)' },
        { text: '' },
      ],
    },
    para('A quote', { style: 'quote' }),
    item('bullet', 'one'),
    item('bullet', 'two', { level: 1 }),
    item('numbered', 'first'),
    item('numbered', 'second'),
    item('todo', 'done', { checked: true }),
    item('todo', 'open'),
    { id: id(), type: 'code', text: 'const a = 1;\nconst b = 2;' },
    { id: id(), type: 'divider' },
    { id: id(), type: 'pageBreak' },
    para('Customer FAQ', { style: 'h2' }),
    para('Detail', { style: 'h3', align: 'center' }),
    item('bullet', 'after a heading'),
  ],
};

describe('articleTextDocument', () => {
  it('maps each paragraph style to its text document style', () => {
    const doc = mapped(RICH);
    const names = paragraphs(doc).map((p) => styleName(doc, p));
    expect(names.slice(0, 5)).toEqual([
      'Title',
      'Subtitle',
      'Heading 1',
      'Normal text',
      QUOTE_STYLE,
    ]);
    expect(names.at(-3)).toBe('Heading 2');
    expect(names.at(-2)).toBe('Heading 3');
  });

  it('keeps alignment and every mark, colour and safe link of the runs; drops an empty run', () => {
    const doc = mapped(RICH);
    const p = paragraphs(doc)[3]!;
    expect(p.props.align).toBe('justify');
    const runs = p.inlines as Run[];
    expect(runs.map((r) => r.text)).toEqual([
      'Busy ',
      'couples',
      ' plan',
      ' on',
      ' Sunday',
      ' see ',
      'the site',
      '\nnext line',
    ]);
    expect(runs[0]!.props).toEqual({ bold: true });
    expect(runs[1]!.props).toEqual({ italic: true, underline: true });
    expect(runs[2]!.props).toEqual({ strike: true, color: '#ff0000', highlight: '#ffff00' });
    expect(runs[3]!.props.vertical).toBe('super');
    expect(runs[4]!.props.vertical).toBe('sub');
    expect(runs[5]!.props.font).toBe('Roboto Mono');
    expect(runs[6]!.link).toBe('https://example.com');
    // A link wears a text document's link look: blue, underlined.
    expect(runs[6]!.props).toEqual({ color: LINK_COLOUR, underline: true });
    expect(runs[7]!.link).toBeUndefined();
    expect(paragraphs(doc).find((x) => Paragraph.text(x) === 'Detail')!.props.align).toBe('center');
  });

  it('makes consecutive items of one kind one list, a new kind a new list, to-dos a checklist', () => {
    const doc = mapped(RICH);
    const listed = paragraphs(doc).filter((p) => p.list);
    const [one, two, first, second, done, open, after] = listed;
    expect(one!.list!.id).toBe(two!.list!.id);
    expect(two!.list!.level).toBe(1);
    expect(first!.list!.id).toBe(second!.list!.id);
    expect(first!.list!.id).not.toBe(one!.list!.id);
    expect(done!.list).toMatchObject({ checked: true });
    expect(open!.list).toMatchObject({ checked: false });
    expect(after!.list!.id).not.toBe(one!.list!.id);
    expect(Object.keys(doc.lists)).toHaveLength(4);
  });

  it('holds a list level to the model’s nine', () => {
    const doc = mapped({ blocks: [item('bullet', 'deep', { level: 40 })] });
    expect(paragraphs(doc)[0]!.list!.level).toBe(8);
  });

  it('writes code in the Code style, a divider as a horizontal line, a page break on the next paragraph', () => {
    const doc = mapped(RICH);
    const ps = paragraphs(doc);
    const codeAt = ps.findIndex((p) => Paragraph.text(p).startsWith('const a'));
    expect(CodeBlocks.of(doc.styles, ps[codeAt]!.style)).toEqual({ language: null });
    expect(Paragraph.text(ps[codeAt]!)).toBe('const a = 1;\nconst b = 2;');
    expect(ps[codeAt + 1]!.props.borders).toEqual({ bottom: HORIZONTAL_LINE });
    expect(Paragraph.text(ps[codeAt + 2]!)).toBe('Customer FAQ');
    expect(ps[codeAt + 2]!.props.pageBreakBefore).toBe(true);
  });

  it('keeps a page break with nothing after it, and two in a row, as empty paragraphs', () => {
    const doc = mapped({
      blocks: [
        para('a'),
        { id: id(), type: 'pageBreak' },
        { id: id(), type: 'pageBreak' },
        para('b'),
        { id: id(), type: 'pageBreak' },
      ],
    });
    expect(
      paragraphs(doc).map((p) => [Paragraph.text(p), p.props.pageBreakBefore ?? false]),
    ).toEqual([
      ['a', false],
      ['', true],
      ['b', true],
      ['', true],
    ]);
  });

  it('carries the article’s style: fonts, sizes, accent and rules on headings, margins, page numbers', () => {
    const doc = mapped(RICH);
    expect(doc.metadata.title).toBe('Brief');
    expect(doc.defaults.text).toMatchObject({ font: 'Inter', size: 12 });
    expect(doc.defaults.paragraph.lineHeight).toEqual({ rule: 'multiple', value: 1.5 });
    expect(doc.defaults.paragraph.spaceAfter).toBe(13.5);
    const h1 = doc.styles.find((s) => s.id === Styles.idOfRole(doc.styles, 'heading1'))!;
    expect(h1.text).toMatchObject({ font: 'Poppins', size: 21, bold: true, color: '#aa3300' });
    expect(h1.paragraph.borders?.bottom?.color).toBe('#aa3300');
    expect(doc.section.setup.margins).toMatchObject({
      top: 108,
      bottom: 108,
      left: 108,
      right: 108,
    });
    const footer = doc.section.headers?.footer?.default?.blocks[0] as Paragraph;
    expect(footer.inlines[0]).toMatchObject({ type: 'field', field: 'page-number' });
  });

  it('takes the tab theme’s accent where the article sets none', () => {
    const doc = mapped({ style: { look: 'report' }, blocks: [para('H', { style: 'h1' })] });
    const h1 = doc.styles.find((s) => s.id === Styles.idOfRole(doc.styles, 'heading1'))!;
    expect(h1.text.color).toBe(ACCENT);
  });

  it('reads an article without a style as Clean: no accent, no rules, no page numbers', () => {
    const doc = mapped({ blocks: [para('T', { style: 'title' })] });
    const title = doc.styles.find((s) => s.id === Styles.idOfRole(doc.styles, 'title'))!;
    expect(title.text.color).toBeUndefined();
    expect(title.paragraph.borders).toBeUndefined();
    expect(doc.section.headers).toBeUndefined();
    expect(doc.defaults.text.font).toBe('Inter');
  });

  it('makes an empty article one empty paragraph', () => {
    expect(paragraphs(mapped({ blocks: [] })).map(Paragraph.text)).toEqual(['']);
  });

  it.each([
    ['zones', { id: 'z', type: 'zone', zone: 'object', width: 10, height: 10 }],
    ['notes', { id: 'n', type: 'paragraph', runs: [{ text: 'x', note: 'el1' }] }],
  ] as const)('refuses an article with %s by name', (check, block) => {
    expect(
      articleTextDocument(
        { blocks: [para('a'), block as ArticleBlock] },
        { title: 't', accent: ACCENT },
      ),
    ).toEqual({ ok: false, check });
  });
});

describe('the migration’s check', () => {
  it('reads the same writing from the text document as from the article', () => {
    const doc = mapped(RICH);
    expect(sameWriting(articleWritingDigest(RICH), textDocumentWritingDigest(doc))).toBe(true);
  });

  it('survives the ODF file the text document is made from', async () => {
    const { bytes } = writeTextDocumentFile(mapped(RICH), 'odt');
    const read = await readTextDocumentFile(bytes);
    if (!read.ok) throw new Error(JSON.stringify(read));
    expect(textDocumentWritingDigest(read.document)).toEqual(articleWritingDigest(RICH));
  });

  it('survives the live state the new document’s room reads back', () => {
    const live = new Y.Doc();
    writeLiveDocument(live, mapped(RICH));
    expect(textDocumentWritingDigest(readLiveDocument(live, 'odf'))).toEqual(
      articleWritingDigest(RICH),
    );
  });

  it('reads a stored tab’s updates as the room does', () => {
    const live = TextDocumentState.load();
    const before = Y.encodeStateVector(live);
    writeLiveDocument(live, mapped(RICH));
    const update = Y.encodeStateAsUpdate(live, before);
    expect(liveWritingDigest([update], 'odf')).toEqual(articleWritingDigest(RICH));
  });

  it('tells a difference: a paragraph changed, one lost, a page break lost', () => {
    const digest = articleWritingDigest(RICH);
    const doc = mapped(RICH);
    expect(sameWriting(digest, { ...textDocumentWritingDigest(doc), pageBreaks: 0 })).toBe(false);
    expect(sameWriting(digest, { ...digest, paragraphs: digest.paragraphs.slice(1) })).toBe(false);
    expect(
      sameWriting(digest, { ...digest, paragraphs: ['x', ...digest.paragraphs.slice(1)] }),
    ).toBe(false);
  });
});
