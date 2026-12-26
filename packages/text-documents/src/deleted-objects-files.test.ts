// docs/specs/034-text-documents/standard-mapping.md "Kept content": what a file kept and LiveDoc does not draw goes
// from the file with what named it, its parts and the parts those name; what the file never named stays the file's own;
// a file nothing was deleted from keeps every part, byte for byte.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readTextDocumentFile, writeTextDocumentFile } from './files';
import { readLiveDocument } from './live/live-read';
import { writeLiveDocument } from './live/live-write';
import type { Block } from './model/blocks';
import type { TextDocument } from './model/text-document';
import { TextDocumentState } from './text-document-state';
import { restoreUpdate } from './versions/version-restore';
import { CONSTRUCTS } from './testing/constructs';
import {
  MARK,
  R,
  MS,
  W,
  rel,
  rels,
  run,
  p,
  text,
  CHART,
  around,
  part,
  CHART_PARTS,
  chartFile,
  ENDNOTES,
  control,
  customItem,
  building,
  op,
  odtAround,
  OBJECT,
  OBJECT_PARTS,
  OBJECT_FILES,
} from './testing/object-files';
import { docx } from './testing/packages';
import { unzipped } from './testing/unzipped';

const read = async (bytes: Uint8Array): Promise<TextDocument> => {
  const r = await readTextDocumentFile(bytes);
  if (!r.ok) throw new Error(r.rejection);
  return r.document;
};
const type = (document: TextDocument) => (document.format === 'odf' ? 'odt' : 'docx');
const written = (document: TextDocument) =>
  unzipped(writeTextDocumentFile(document, type(document)).bytes);
/** The parts that hold the marker. */
const marked = (parts: Map<string, Uint8Array>) =>
  [...parts].flatMap(([name, data]) => (Buffer.from(data).includes(MARK) ? [name] : []));

/** The document opened as a live one, its block `at` deleted, as a person does it. */
async function opened(bytes: Uint8Array) {
  const document = await read(bytes);
  const doc = TextDocumentState.load();
  writeLiveDocument(doc, document);
  const now = () => readLiveDocument(doc, document.format);
  return {
    doc,
    now,
    file: () => written(now()),
    drop: (at = 1) => doc.transact(() => TextDocumentState.body(doc).delete(at, 1)),
  };
}

describe('an object deleted from a document', () => {
  for (const [name, bytes] of Object.entries(OBJECT_FILES))
    it(`leaves the file with everything it named: ${name}`, async () => {
      const live = await opened(bytes());
      expect(marked(await live.file())).not.toEqual([]);
      live.drop();
      expect(marked(await live.file())).toEqual([]);
    });

  it('leaves nothing pointing at a part that is gone', async () => {
    const live = await opened(chartFile());
    live.drop();
    const parts = await live.file();
    expect([...parts.keys()].filter((n) => /chart|embeddings/.test(n))).toEqual([]);
    for (const [name, data] of parts)
      if (/rels$|Content_Types/.test(name))
        expect(new TextDecoder().decode(data)).not.toMatch(/charts\/|embeddings\//);
  });

  it('comes back whole when it is undone', async () => {
    const live = await opened(chartFile());
    const before = await live.file();
    const undo = new Y.UndoManager(TextDocumentState.body(live.doc));
    live.drop();
    expect(marked(await live.file())).toEqual([]);
    undo.undo();
    expect(await live.file()).toEqual(before);
  });

  it('comes back whole with a restored version', async () => {
    const live = await opened(chartFile());
    const before = await live.file();
    const version = Y.encodeSnapshot(Y.snapshot(live.doc));
    live.drop();
    const state = Y.encodeStateAsUpdate(live.doc);
    Y.applyUpdate(live.doc, restoreUpdate([state], version)!);
    expect(await live.file()).toEqual(before);
  });

  it('keeps its parts while a copy of it stands', async () => {
    const live = await opened(
      docx(around(p(CHART)) + p(CHART), {
        rels: rel('rId5', 'chart', 'charts/chart1.xml'),
        entries: CHART_PARTS,
      }),
    );
    const before = marked(await live.file());
    live.drop();
    expect(marked(await live.file())).toEqual(before);
  });

  it('leaves the other entries of a part they shared', async () => {
    const live = await opened(OBJECT_FILES['an endnote']!());
    live.drop();
    const xml = new TextDecoder().decode((await live.file()).get('word/endnotes.xml'));
    expect(xml).toContain('Stays.');
    expect(xml).toContain('w:type="separator"');
    expect(xml).not.toContain('w:id="2"');
  });

  it('takes only the custom XML it was bound to', async () => {
    const live = await opened(
      docx(around(control('{ab}')), {
        rels:
          rel('rId5', 'customXml', '../customXml/item1.xml') +
          rel('rId6', 'customXml', '../customXml/item2.xml'),
        entries: [...customItem(1, '{AB}'), ...customItem(2, '{CD}', 'The template’s own.')],
      }),
    );
    live.drop();
    const names = [...(await live.file()).keys()].filter((n) => n.startsWith('customXml'));
    expect(names.sort()).toEqual([
      'customXml/_rels/item2.xml.rels',
      'customXml/item2.xml',
      'customXml/itemProps2.xml',
    ]);
  });

  it('is not listed as lost by a conversion', async () => {
    const live = await opened(chartFile());
    live.drop();
    expect(writeTextDocumentFile(live.now(), 'odt').losses).toEqual([]);
  });
});

describe('the people of a file', () => {
  const people = `<?xml version="1.0"?><w15:people xmlns:w15="${MS}/word/2012/wordml"><w15:person w15:author="${MARK}"/><w15:person w15:author="Once Here"/></w15:people>`;
  const file = () =>
    docx(
      `<w:p><w:commentRangeStart w:id="0"/>${run('<w:t>First.</w:t>')}<w:commentRangeEnd w:id="0"/>${run('<w:commentReference w:id="0"/>')}</w:p>`,
      {
        rels:
          rel('rId5', 'comments', 'comments.xml') +
          rel('rId6', `${MS}/2011/relationships/people`, 'people.xml'),
        entries: [
          part(
            'word/comments.xml',
            `<?xml version="1.0"?><w:comments ${W}><w:comment w:id="0" w:author="${MARK}" w:initials="M">${text('Hm.')}</w:comment></w:comments>`,
          ),
          part('word/people.xml', people),
        ],
      },
    );

  it('go with their last comment, and who had none in the file stays', async () => {
    const document = await read(file());
    expect(marked(await written(document))).toContain('word/people.xml');
    const { comments: _, ...rest } = document;
    const parts = await written(rest);
    expect(marked(parts)).toEqual([]);
    expect(new TextDecoder().decode(parts.get('word/people.xml'))).toContain('Once Here');
  });
});

describe('a file nothing was deleted from', () => {
  const own = docx(around(p(CHART)) + p(run('<w:endnoteReference w:id="2"/>')), {
    rels:
      rel('rId5', 'chart', 'charts/chart1.xml') +
      rel('rId6', 'chart', 'charts/orphan.xml') +
      rel('rId7', 'endnotes', 'endnotes.xml') +
      rel('rId8', 'theme', 'theme/theme1.xml') +
      rel('rId10', 'https://example.com/unheard-of', 'own/thing.xml') +
      rel('rId11', 'customXml', '../customXml/item1.xml'),
    entries: [
      ...CHART_PARTS,
      part('word/charts/orphan.xml', '<o/>'),
      part('word/endnotes.xml', ENDNOTES),
      part('word/theme/theme1.xml', '<t/>'),
      part('word/own/thing.xml', '<t/>'),
      part('word/loose.bin', 'loose'),
      ...customItem(1, '{AB}', 'own'),
    ],
  });
  const ownOdt = odtAround(OBJECT, [
    ...OBJECT_PARTS,
    part('Pictures/orphan.png', 'own'),
    part('Configurations2/toolbar/bar.xml', '<b/>'),
    part('manifest.rdf', '<r/>'),
  ]);

  it.each([
    ['.docx', own],
    ['.odt', ownOdt],
  ])('keeps every part, byte for byte (%s)', async (_name, bytes) => {
    const before = await unzipped(bytes);
    const after = await (await opened(bytes)).file();
    const rewritten =
      /^(\[Content_Types\]\.xml|_rels\/\.rels|mimetype|META-INF\/manifest\.xml|content\.xml|word\/document\.xml|word\/_rels\/document\.xml\.rels)$/;
    const named = (data: Uint8Array | undefined) =>
      new TextDecoder().decode(data).match(/<Relationship .*?\/>/g);
    for (const [name, data] of before)
      if (/\.rels$/.test(name) && !rewritten.test(name))
        expect([name, named(after.get(name))]).toEqual([name, named(data)]);
      else if (!rewritten.test(name)) expect([name, after.get(name)]).toEqual([name, data]);
  });

  it('keeps what the file never named after an object is deleted', async () => {
    const live = await opened(own);
    live.drop();
    const names = [...(await live.file()).keys()];
    expect(names).toEqual(
      expect.arrayContaining([
        'word/charts/orphan.xml',
        'word/theme/theme1.xml',
        'word/own/thing.xml',
        'word/loose.bin',
        'customXml/item1.xml',
      ]),
    );
    expect(names).not.toContain('word/charts/chart1.xml');
  });
});

describe('an object in a header', () => {
  const headerXml = (inner: string) =>
    `<?xml version="1.0"?><w:hdr ${W} xmlns:r="${R}">${inner}</w:hdr>`;
  const section = '<w:sectPr><w:headerReference w:type="default" r:id="rId7"/></w:sectPr>';
  const file = (header: string, body = around('')) =>
    docx(body + section, {
      rels: rel('rId7', 'header', 'header1.xml') + rel('rId5', 'chart', 'charts/chart1.xml'),
      entries: [
        part('word/header1.xml', headerXml(header)),
        part('word/_rels/header1.xml.rels', rels(rel('rId5', 'image', 'media/image1.png'))),
        part('word/media/image1.png', MARK),
        ...CHART_PARTS.map((e) => ({ ...e, data: String(e.data).replaceAll(MARK, 'CHART') })),
      ],
    });
  const withHeader = (document: TextDocument, change: (blocks: readonly Block[]) => Block[]) => {
    const { headers } = document.section;
    const story = headers!.header!.default!;
    return {
      ...document,
      section: {
        ...document.section,
        headers: {
          ...headers,
          header: { default: { ...story, blocks: change(story.blocks) } },
        },
      },
    };
  };
  const picture = p(
    run('<w:pict><v:shape xmlns:v="urn:v"><v:imagedata r:id="rId5"/></v:shape></w:pict>'),
  );

  it('goes with its parts, whatever else has its relationship’s id', async () => {
    const document = await read(file(picture + text('Header.'), around(p(CHART))));
    expect(marked(await written(document))).toEqual(['word/media/image1.png']);
    const parts = await written(withHeader(document, (blocks) => blocks.slice(1)));
    expect(marked(parts)).toEqual([]);
    expect([...parts.keys()]).toContain('word/charts/chart1.xml');
  });

  it('keeps its parts when it is moved there from the body', async () => {
    const document = await read(
      docx(around(p(CHART)) + section, {
        rels: rel('rId7', 'header', 'header1.xml') + rel('rId5', 'chart', 'charts/chart1.xml'),
        entries: [part('word/header1.xml', headerXml(text('Header.'))), ...CHART_PARTS],
      }),
    );
    const [first, chart, last] = document.body;
    const moved = withHeader({ ...document, body: [first!, last!] }, (blocks) => [
      ...blocks,
      chart!,
    ]);
    const parts = await written(moved);
    expect(marked(parts)).toContain('word/embeddings/Sheet1.xlsx');
    const again = await read(writeTextDocumentFile(moved, 'docx').bytes);
    expect(marked(await written(again))).toContain('word/embeddings/Sheet1.xlsx');
    const of = (name: string) => new TextDecoder().decode(parts.get(name));
    const id = /<c:chart[^>]*r:id="([^"]+)"/.exec(of('word/header1.xml'))![1];
    expect(of('word/_rels/header1.xml.rels')).toContain(`Id="${id}"`);
    expect(of('word/_rels/header1.xml.rels')).toContain('charts/chart1.xml');
  });
});

describe('an object in a header of an OpenDocument file', () => {
  it('goes with its entries, and its words with it', async () => {
    const NS = [
      ['office', 'urn:oasis:names:tc:opendocument:xmlns:office:1.0'],
      ['style', 'urn:oasis:names:tc:opendocument:xmlns:style:1.0'],
      ['text', 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'],
      ['draw', 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0'],
      ['xlink', 'http://www.w3.org/1999/xlink'],
      ['fo', 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0'],
    ].map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`);
    const styles = `<?xml version="1.0"?><office:document-styles ${NS.join(' ')}><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"><style:header>${OBJECT}${op(MARK)}${op('Header.')}</style:header></style:master-page></office:master-styles></office:document-styles>`;
    const document = await read(odtAround('', [part('styles.xml', styles), ...OBJECT_PARTS]));
    expect(marked(await written(document))).toHaveLength(5);
    const { headers } = document.section;
    const story = headers!.header!.default!;
    const header = { default: { ...story, blocks: story.blocks.slice(2) } };
    const parts = await written({
      ...document,
      section: { ...document.section, headers: { ...headers, header } },
    });
    expect(new TextDecoder().decode(parts.get('styles.xml'))).toContain('Header.');
    expect(marked(parts)).toEqual([]);
  });
});

describe('an image watermark taken off', () => {
  it.each(['odf', 'ooxml'] as const)('takes its picture out of the file (%s)', async (format) => {
    const made = CONSTRUCTS.imageWatermark!(format);
    const document = await read(writeTextDocumentFile(made, type(made)).bytes);
    expect(document.watermark?.kind).toBe('image');
    const pictures = (parts: Map<string, Uint8Array>) =>
      [...parts].filter(([name]) => /\.png$/.test(name)).length;
    expect(pictures(await written(document))).toBe(1);
    const { watermark: _, ...rest } = document;
    expect(pictures(await written(rest))).toBe(0);
  });
});

describe('a document opened before what is the file’s own was read', () => {
  const before = (document: TextDocument): TextDocument => {
    const { own: _, ...source } = document.source!;
    return { ...document, source };
  };

  it('loses an object’s parts with it, and keeps what no object names', async () => {
    const document = before(
      await read(
        docx(around(p(CHART)), {
          rels:
            rel('rId5', 'chart', 'charts/chart1.xml') +
            rel('rId8', 'theme', 'theme/theme1.xml') +
            rel('rId9', 'glossaryDocument', 'glossary/document.xml') +
            rel('rId11', 'customXml', '../customXml/item1.xml'),
          entries: [
            ...CHART_PARTS,
            part('word/theme/theme1.xml', '<t/>'),
            part(
              'word/glossary/document.xml',
              `<w:glossaryDocument ${W}><w:docParts>${building('Own', 'Stays.')}</w:docParts></w:glossaryDocument>`,
            ),
            ...customItem(1, '{AB}', 'own'),
          ],
        }),
      ),
    );
    expect(marked(await written(document))).toHaveLength(3);
    const parts = await written({ ...document, body: [document.body[0]!] });
    expect(marked(parts)).toEqual([]);
    expect([...parts.keys()]).toEqual(
      expect.arrayContaining([
        'word/theme/theme1.xml',
        'word/glossary/document.xml',
        'customXml/item1.xml',
      ]),
    );
  });

  it('keeps an OpenDocument package’s own entries', async () => {
    const document = before(
      await read(odtAround(OBJECT, [...OBJECT_PARTS, part('Configurations2/a.xml', '<b/>')])),
    );
    const parts = await written({ ...document, body: [document.body[0]!] });
    expect(marked(parts)).toEqual([]);
    expect([...parts.keys()]).toContain('Configurations2/a.xml');
  });
});
