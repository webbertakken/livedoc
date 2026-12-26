// signing.md "What came after a signature is said whole": everything the later saves changed or added is explained by
// a kind the panel lists, by the file's own objects, or it is named as another change. Files another program changed
// are written by hand over a file signed here; the honest ones are LiveDoc's own.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import type { LaterChanges } from '../later-changes';
import { PdfLiveChanges } from '../live-changes';
import { Mark, MARK_KINDS } from '../mark';
import type { PageName } from '../page-name';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PdfThreads } from '../threads';
import { MARKED_AT, markOf, markPictures, PHOTO_KEY } from '../testing/every-mark';
import {
  fieldsPdf,
  markFaceFiles,
  picturePdf,
  rawPdf,
  readerWasm,
  signedCopy,
  signedPdf,
  signedThenMarkedPdf,
  textPdf,
  twiceSignedPdf,
} from '../testing/fixtures';
import {
  drawing,
  CHANGED_WORDS,
  FIELD_LOOK,
  FONT,
  LAYERED,
  layeredObjects,
  METADATA,
  numberOf,
  objectIn,
  PICTURE_CHANGED,
  revised,
  streamOf,
  type Revision,
} from '../testing/signed-and-changed';
import { testTimeStampAuthority } from '../testing/time-stamps';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { timeStampDocument } from './document-time-stamp';
import { createPdfEngine } from './index';

const NOTHING = {
  marksAdded: [],
  marksChanged: [],
  marksRemoved: [],
  fieldsFilled: 0,
  signatures: 0,
  pages: false,
  drawn: [],
  verification: false,
  other: false,
} satisfies LaterChanges;

let engine: PdfEngine;
let signed: Uint8Array<ArrayBuffer>;
let layered: Uint8Array<ArrayBuffer>;
/** The number a new object of `layered` may take. */
const NEW = 60;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
  signed = await signedPdf();
  layered = await signedCopy(rawPdf(layeredObjects(), `/Info ${LAYERED.information} 0 R`));
});

const signerFile = () =>
  new Uint8Array(readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)));

/** What the row of the earliest signature reads of `file`: the signature still holds, and what changed after it. */
async function changedAfter(file: Uint8Array<ArrayBuffer>) {
  const opened = await engine.open(file.slice());
  if (!opened.ok) throw new Error('the file did not open');
  const signatures = await engine.signatures();
  // The form may list a later signature's field before an earlier one's.
  const ends = signatures.map(({ signedBytes }) => signedBytes ?? Number.POSITIVE_INFINITY);
  const first = ends.indexOf(Math.min(...ends));
  expect(signatures[first]).toMatchObject({ check: 'intact', covers: 'earlier-state' });
  return engine.laterChanges(first);
}

const objects = (...list: Revision['objects'][number][]) => ({ objects: list });
/** The layered file signed, then saved with these objects by another program. */
const saved = (...list: Revision['objects'][number][]) =>
  changedAfter(revised(layered, objects(...list)));
const inLayered = (number: number) => objectIn(layered, number);
const withKey = (number: number, entry: string) =>
  inLayered(number).replace(/>>\s*$/, `${entry} >>`);

const MARK = `<< /Type /Annot /Subtype /Square /Rect [300 740 320 760] /C [1 0.8 0] /NM (new) /P ${LAYERED.page} 0 R >>`;
const pageWith = (...annotations: number[]) =>
  inLayered(LAYERED.page).replace(
    /\/Annots \[[^\]]*\]/,
    `/Annots [${annotations.map((n) => `${n} 0 R`).join(' ')}]`,
  );
const { field, link, mark } = LAYERED;

describe('other words for a page after it was signed', () => {
  it('are named, alone or beside a mark that says nothing of them', async () => {
    const words = numberOf(signed, /54686520/);
    const page = numberOf(signed, /\/Type \/Page\s/);
    const alone = revised(signed, objects([words, drawing(CHANGED_WORDS)]));
    expect(await changedAfter(alone)).toEqual({ ...NOTHING, drawn: [1] });
    const beside = revised(
      signed,
      objects(
        [words, drawing(CHANGED_WORDS)],
        [page, objectIn(signed, page).replace(/>>\s*$/, '/Annots [40 0 R] >>')],
        [40, '<< /Type /Annot /Subtype /Square /Rect [500 740 520 760] /NM (m1) >>'],
      ),
    );
    expect(await changedAfter(beside)).toEqual({ ...NOTHING, marksAdded: [1], drawn: [1] });
  });

  it('are named behind a certified file', async () => {
    const now = new Date(Date.UTC(2026, 11, 4, 17, 20));
    const read = await readCertificateFile(signerFile(), 'livedoc', now);
    if (!read.ok) throw new Error(read.reason);
    const certified = await signWithCertificate(await textPdf(1), read.signer, {
      now,
      certify: 'fields-and-marks',
    });
    if (!certified.ok) throw new Error(certified.reason);
    const words = numberOf(certified.bytes, /54686520/);
    expect(
      await changedAfter(revised(certified.bytes, objects([words, drawing(CHANGED_WORDS)]))),
    ).toEqual({ ...NOTHING, drawn: [1] });
    expect((await engine.signatures())[0]!.certifies).toBe('fields-and-marks');
  });
});

describe('what a page draws, changed after it was signed', () => {
  it.each([
    ['its words, on both pages that show them', LAYERED.words, drawing(CHANGED_WORDS), [1, 2]],
    ['a font, the same letters drawing others', LAYERED.font, FONT('ZapfDingbats'), [1, 2]],
    ['a picture', LAYERED.picture, PICTURE_CHANGED, [1]],
    ['a picture inside a form', LAYERED.formPicture, PICTURE_CHANGED, [1]],
    ['words where nothing stood', LAYERED.nothing, drawing(CHANGED_WORDS), [1]],
  ])('names %s', async (_what, number, value, drawn) => {
    expect(await saved([number, value])).toMatchObject({ drawn });
    // Beside a mark, too.
    expect(
      await saved([number, value], [LAYERED.page, pageWith(field, link, mark, NEW)], [NEW, MARK]),
    ).toMatchObject({ drawn, marksAdded: [1] });
  });

  it('names other contents, other resources and a transparency group of the page', async () => {
    const page = inLayered(LAYERED.page);
    const contents = page.replace('[4 0 R 90 0 R]', `${NEW} 0 R`);
    expect(await saved([LAYERED.page, contents], [NEW, drawing(CHANGED_WORDS)])).toEqual({
      ...NOTHING,
      drawn: [1],
    });
    const resources = page.replace('/P 6 0 R', '/P 8 0 R');
    expect(await saved([LAYERED.page, resources])).toEqual({ ...NOTHING, drawn: [1] });
    expect(
      await saved([LAYERED.page, withKey(LAYERED.page, '/Group << /S /Transparency >>')]),
    ).toEqual({ ...NOTHING, drawn: [1] });
  });

  it('names a picture freed, and one that took the number of a field’s look', async () => {
    const freed = revised(layered, { objects: [], deleted: [LAYERED.picture] });
    expect(await changedAfter(freed)).toEqual({ ...NOTHING, drawn: [1] });
    // One object for the field's look and the page: explained as the field's, still named for the page.
    const shared = await signedCopy(
      rawPdf(
        layeredObjects().map((object) => object.replace('/P 6 0 R', '/P 12 0 R')),
        `/Info ${LAYERED.information} 0 R`,
      ),
    );
    expect(
      await changedAfter(revised(shared, objects([LAYERED.fieldLook, FIELD_LOOK('900')]))),
    ).toEqual({ ...NOTHING, fieldsFilled: 1, drawn: [1] });
  });

  it('names words a page points at under another generation, which some readers draw', async () => {
    const pointing = await signedCopy(
      rawPdf(
        layeredObjects().map((object) => object.replace('[4 0 R 90 0 R]', '[4 0 R 12 1 R]')),
        `/Info ${LAYERED.information} 0 R`,
      ),
    );
    const file = revised(pointing, objects([LAYERED.fieldLook, drawing(CHANGED_WORDS)]));
    expect(await changedAfter(file)).toMatchObject({ drawn: [1] });
  });

  it('names pages changed for another box, turn, order, a page added and one taken out', async () => {
    const box = withKey(LAYERED.page, '/MediaBox [0 100 612 892]');
    expect(await saved([LAYERED.page, box])).toEqual({ ...NOTHING, pages: true });
    expect(await saved([LAYERED.page, withKey(LAYERED.page, '/Rotate 90')])).toEqual({
      ...NOTHING,
      pages: true,
    });
    const tree = inLayered(LAYERED.pages);
    const kids = (list: string, count: number) =>
      tree.replace(/\[3 0 R 18 0 R\]/, `[${list}]`).replace('/Count 2', `/Count ${count}`);
    expect(await saved([LAYERED.pages, kids('18 0 R 3 0 R', 2)])).toMatchObject({ pages: true });
    expect(await saved([LAYERED.pages, kids('3 0 R', 1)])).toMatchObject({
      pages: true,
      other: false,
    });
    const added = inLayered(LAYERED.secondPage).replace('/Contents 4 0 R', `/Contents 61 0 R`);
    expect(
      await saved(
        [LAYERED.pages, kids(`3 0 R 18 0 R ${NEW} 0 R`, 3)],
        [NEW, added],
        [61, drawing(CHANGED_WORDS)],
      ),
    ).toEqual({ ...NOTHING, pages: true });
    const inherited = tree.replace('[0 0 612 792]', '[0 0 612 700]');
    expect(await saved([LAYERED.pages, inherited])).toMatchObject({ pages: true });
  });
});

describe('another change after it was signed', () => {
  it.each([
    ['a layer switched on', LAYERED.layers, '<< /OCGs [9 0 R] /D << /Order [9 0 R] >> >>'],
    ['page labels', LAYERED.labels, '<< /Nums [0 << /S /r >>] >>'],
    ['a bookmark', LAYERED.bookmark, '<< /Title (Another) /Parent 15 0 R /Dest [3 0 R /Fit] >>'],
    [
      'where a link leads',
      LAYERED.link,
      '<< /Type /Annot /Subtype /Link /Rect [72 500 172 520] /P 3 0 R /A << /S /URI /URI (https://example.org/) >> >>',
    ],
    ['the title', LAYERED.information, '<< /Title (Another) /ModDate (D:20261101000000Z) >>'],
    ['the metadata’s title', LAYERED.metadata, METADATA('Another', '2026-11-01')],
  ])('names %s', async (_what, number, value) => {
    expect(await saved([number, value])).toEqual({ ...NOTHING, other: true });
    expect(
      await saved([number, value], [LAYERED.page, pageWith(field, link, mark, 70)], [70, MARK]),
    ).toEqual({ ...NOTHING, marksAdded: [1], other: true });
  });

  it('names a script the document runs, and a key of the page LiveDoc doesn’t list', async () => {
    const script = '/OpenAction << /S /JavaScript /JS (app.beep()) >>';
    expect(await saved([LAYERED.catalogue, withKey(LAYERED.catalogue, script)])).toEqual({
      ...NOTHING,
      other: true,
    });
    expect(await saved([LAYERED.page, withKey(LAYERED.page, '/Dur 1')])).toEqual({
      ...NOTHING,
      other: true,
    });
  });

  it('names a link or a field put on a page or taken off it, and annotations set in another order', async () => {
    const other = { ...NOTHING, other: true };
    expect(await saved([LAYERED.page, pageWith(field, mark)])).toEqual(other);
    expect(await saved([LAYERED.page, pageWith(link, mark)])).toEqual(other);
    expect(await saved([LAYERED.page, pageWith(mark, link, field)])).toEqual(other);
    const placed = inLayered(LAYERED.field).replace('(total)', '(more)');
    expect(
      await saved([LAYERED.page, pageWith(field, link, mark, NEW)], [NEW, placed]),
    ).toMatchObject({ other: true });
  });

  it('names a mark that acts, or shows only sometimes', async () => {
    const page = [LAYERED.page, pageWith(field, link, mark, NEW)] as const;
    for (const more of ['/A << /S /JavaScript /JS (app.beep()) >>', '/OC 9 0 R'])
      expect(await saved(page, [NEW, MARK.replace(/>>$/, `${more} >>`)])).toEqual({
        ...NOTHING,
        marksAdded: [1],
        other: true,
      });
  });

  it('names a field shown, moved, or added, and other resources for the form', async () => {
    const place = inLayered(LAYERED.field);
    for (const changed of [
      place.replace('/F 4', '/F 0'),
      place.replace('[72 600 272 620]', '[72 700 272 720]'),
      place.replace('(total)', '(sum)'),
      place.replace(/>>\s*$/, '/AA << /F << /S /JavaScript /JS (app.beep()) >> >> >>'),
      place.replace(/>>\s*$/, '/Ff 1 >>'),
    ])
      expect(await saved([LAYERED.field, changed])).toMatchObject({ other: true });
    const form = objectIn(layered, LAYERED.acroForm);
    for (const changed of [
      form.replace(/\/Fields\s*\[/, `/Fields [${NEW} 0 R `),
      form.replace(/\/F0 5 0 R/, '/F0 8 0 R'),
      form.replace(/>>\s*$/, '/CO [11 0 R] >>'),
      form.replace(/\/NeedAppearances false/, '').replace(/>>\s*$/, '/NeedAppearances true >>'),
    ]) {
      expect(changed).not.toBe(form);
      expect(await saved([LAYERED.acroForm, changed])).toMatchObject({ other: true });
    }
  });

  it('names the signature’s own field changed, or another signature put in it', async () => {
    const own = numberOf(layered, /\/FT\s*\/Sig/);
    const place = objectIn(layered, own);
    expect(await saved([own, place.replace('/F 132', '/F 4')])).toEqual({
      ...NOTHING,
      other: true,
    });
  });

  it('names a place of no field changed, but for its value', async () => {
    const orphaned = await signedCopy(
      rawPdf(layeredObjects().map((object) => object.replace('/Fields [11 0 R]', '/Fields []'))),
    );
    const place = objectIn(orphaned, LAYERED.field);
    expect(
      await changedAfter(
        revised(orphaned, objects([LAYERED.field, place.replace('(100)', '(900)')])),
      ),
    ).toMatchObject({ fieldsFilled: 1, other: false });
    expect(
      await changedAfter(
        revised(orphaned, objects([LAYERED.field, place.replace('/F 4', '/F 0')])),
      ),
    ).toMatchObject({ other: true });
  });

  it('names an empty signature field added, or one signed by nothing', async () => {
    const empty = `<< /Type /Annot /Subtype /Widget /FT /Sig /T (Approve) /P 3 0 R /Rect [72 300 172 340] >>`;
    const form = objectIn(layered, LAYERED.acroForm);
    const own = numberOf(layered, /\/FT\s*\/Sig/);
    expect(
      await saved(
        [LAYERED.acroForm, form.replace(`${own} 0 R`, `${own} 0 R ${NEW} 0 R`)],
        [LAYERED.page, pageWith(field, link, mark, NEW)],
        [NEW, empty],
      ),
    ).toMatchObject({ other: true });
  });

  it('names what can’t be read as one addition after another', async () => {
    const honest = revised(
      layered,
      objects([LAYERED.page, pageWith(field, link, mark, NEW)], [NEW, MARK]),
    );
    const text = Buffer.from(honest).toString('latin1');
    const file = (changed: string) => new Uint8Array(Buffer.from(changed, 'latin1'));
    const tail = layered.length;
    const at = text.lastIndexOf('/Prev ');
    for (const changed of [
      // Bytes no entry lists, after the last end mark or among the objects.
      `${text}99 0 obj\n<< /A 1 >>\nendobj\n`,
      // Another section than the signed file's own is said to come before.
      `${text.slice(0, at)}/Prev 1${text.slice(text.indexOf(' ', at + 6))}`,
      // A key written twice: readers differ on which counts.
      text.slice(0, tail) + text.slice(tail).replace('/NM (new)', '/NM (nw) /NM (n)'),
    ])
      expect(await changedAfter(file(changed))).toMatchObject({ other: true });
  });
});

describe('a change the panel lists', () => {
  it('is a mark added, changed, taken away, or given another look, and nothing else', async () => {
    const page = [LAYERED.page, pageWith(field, link, mark, NEW)] as const;
    expect(await saved(page, [NEW, MARK])).toEqual({ ...NOTHING, marksAdded: [1] });
    expect(await saved([LAYERED.page, pageWith(field, link)])).toEqual({
      ...NOTHING,
      marksRemoved: [1],
    });
    const old = inLayered(LAYERED.mark);
    expect(await saved([LAYERED.mark, old.replace('[1 0 0]', '[0 1 0]')])).toEqual({
      ...NOTHING,
      marksChanged: [1],
    });
    // What it draws changed, and nothing the reader says of a mark.
    const look = streamOf('/Type /XObject /Subtype /Form /BBox [0 0 9 9]', '0 0 9 9 re f');
    expect(
      await saved([LAYERED.mark, old.replace(/>>\s*$/, `/AP << /N ${NEW} 0 R >> >>`)], [NEW, look]),
    ).toEqual({ ...NOTHING, marksChanged: [1] });
  });

  it('is a mark with its pop-up; a pop-up that draws is another change', async () => {
    const page = [LAYERED.page, pageWith(field, link, mark, NEW, 61)] as const;
    const marked = MARK.replace(/>>$/, '/Popup 61 0 R >>');
    const popup = (more = '') =>
      `<< /Type /Annot /Subtype /Popup /Rect [400 700 500 760] /Parent ${NEW} 0 R ${more} >>`;
    expect(await saved(page, [NEW, marked], [61, popup()])).toEqual({
      ...NOTHING,
      marksAdded: [1],
    });
    expect(await saved(page, [NEW, marked], [61, popup('/AP << /N 7 0 R >>')])).toMatchObject({
      other: true,
    });
  });

  it('is a field’s value, its look alone, or both', async () => {
    const place = inLayered(LAYERED.field);
    const one = { ...NOTHING, fieldsFilled: 1 };
    expect(await saved([LAYERED.fieldLook, FIELD_LOOK('900')])).toEqual(one);
    expect(await saved([LAYERED.nothing, FIELD_LOOK('900')])).toMatchObject({ fieldsFilled: 1 });
    expect(
      await saved(
        [LAYERED.field, place.replace('(100)', '(900)').replace('/N 12 0 R', `/N ${NEW} 0 R`)],
        [NEW, FIELD_LOOK('900')],
      ),
    ).toEqual(one);
  });

  it('is read out of objects packed together, as Acrobat saves them', async () => {
    const packed = (value: string) =>
      revised(layered, {
        objects: [],
        packed: [
          [LAYERED.page, pageWith(field, link, mark, NEW)],
          [NEW, value],
        ],
      });
    expect(await changedAfter(packed(MARK))).toEqual({ ...NOTHING, marksAdded: [1] });
    const fonts = revised(layered, {
      objects: [],
      packed: [[LAYERED.font, FONT('ZapfDingbats')]],
    });
    // The field's look is set in the same font.
    expect(await changedAfter(fonts)).toMatchObject({ drawn: [1, 2], fieldsFilled: 1 });
  });

  it('is nothing named for the save’s own date, beside what is', async () => {
    expect(
      await saved(
        [LAYERED.page, pageWith(field, link, mark, NEW)],
        [NEW, MARK],
        [LAYERED.information, '<< /Title (Invoice) /ModDate (D:20261202000000Z) >>'],
        [LAYERED.metadata, METADATA('Invoice', '2026-12-02')],
      ),
    ).toEqual({ ...NOTHING, marksAdded: [1] });
  });
});

describe('how another program writes its saves', () => {
  const page = () => [LAYERED.page, pageWith(field, link, mark, NEW)] as const;
  const added = { ...NOTHING, marksAdded: [1] };

  it('may leave the list of objects out of the list, and take it for no object', async () => {
    const packed: Revision['objects'] = [page(), [NEW, MARK]];
    expect(
      await changedAfter(revised(layered, { objects: [], packed, listsItself: false })),
    ).toEqual(added);
  });

  it('may say a stream’s length elsewhere; one that does not come to it is another change', async () => {
    const look = (length: number) =>
      saved(
        page(),
        [NEW, MARK.replace(/>>$/, '/AP << /N 61 0 R >> >>')],
        [
          61,
          '<< /Type /XObject /Subtype /Form /BBox [0 0 9 9] /Resources << >> /Length 62 0 R >>\nstream\n0 0 9 9 re f\nendstream',
        ],
        [62, String(length)],
      );
    expect(await look(12)).toEqual(added);
    expect(await look(5)).toMatchObject({ marksAdded: [1], other: true });
    expect(await look(500)).toMatchObject({ marksAdded: [1], other: true });
  });

  it('may list the objects twice, for older readers and newer; two lists that differ are another change', async () => {
    const twice = (own: string) => {
      const plain = revised(layered, objects(page(), [NEW, MARK]));
      const text = Buffer.from(plain).toString('latin1');
      const at = text.lastIndexOf('xref\n', text.lastIndexOf('trailer'));
      const list = [...text.slice(at).matchAll(/(\d+) 1\n(\d{10}) 00000 n/g)].map(
        ([, number, place]) => [Number(number), Number(place)] as const,
      );
      const bytes = list.flatMap(([, place]) => [
        1,
        ...[16, 8, 0].map((s) => (place >>> s) & 0xff),
      ]);
      const index = list.map(([number]) => `${number} 1`).join(' ');
      const stream = `80 0 obj\n${streamOf(`/Type /XRef /Size 81 /W [1 3 0] /Index [${own || index}]`, String.fromCharCode(...bytes))}\nendobj\n`;
      const rest = text
        .slice(at)
        .replace(' /Prev', ` /XRefStm ${at} /Prev`)
        .replace(/\/Size \d+/, '/Size 81')
        .replace(/startxref\n\d+/, `startxref\n${at + stream.length}`);
      return new Uint8Array(Buffer.from(text.slice(0, at) + stream + rest, 'latin1'));
    };
    expect(await changedAfter(twice(''))).toEqual(added);
    expect(await changedAfter(twice(`${LAYERED.page} 1 70 1`))).toMatchObject({ other: true });
  });

  it('may write the page’s resources anew under another number, the same in all they hold', async () => {
    const other = inLayered(LAYERED.page).replace('/F0 5 0 R', `/F0 ${NEW} 0 R`);
    expect(await saved([LAYERED.page, other], [NEW, FONT('Helvetica')])).toEqual(NOTHING);
    expect(await saved([LAYERED.page, other], [NEW, FONT('Courier')])).toEqual({
      ...NOTHING,
      drawn: [1],
    });
  });

  it('may leave what an earlier save wrote where nothing points at it any more', async () => {
    const evidence = (number: number) =>
      withKey(LAYERED.catalogue, `/DSS << /Certs [${number} 0 R] >>`);
    const once = revised(
      layered,
      objects([LAYERED.catalogue, evidence(NEW)], [NEW, streamOf('', 'one')]),
    );
    const again = revised(
      once,
      objects([LAYERED.catalogue, evidence(61)], [61, streamOf('', 'two')]),
    );
    expect(await changedAfter(again)).toEqual({ ...NOTHING, verification: true });
  });

  it('may write the information anew under another number; another title is another change', async () => {
    const titled = (title: string) =>
      changedAfter(
        revised(layered, {
          objects: [
            page(),
            [NEW, MARK],
            [61, `<< /Title (${title}) /ModDate (D:20261202000000Z) >>`],
          ],
          trailer: '/Info 61 0 R',
        }),
      );
    expect(await titled('Invoice')).toEqual(added);
    expect(await titled('Another')).toEqual({ ...added, other: true });
  });
});

describe('a file LiveDoc signed and added to', () => {
  /** `stored` with live changes written in, as Download and the room write them. */
  async function baked(
    stored: Uint8Array<ArrayBuffer>,
    make: (page: PageName) => PdfChange[],
    then: (doc: ReturnType<typeof PdfLiveChanges.load>) => void = () => {},
  ) {
    const opened = await engine.open(stored.slice());
    if (!opened.ok) throw new Error('the fixture did not open');
    const doc = PdfLiveChanges.load();
    const made = PdfChangeset.apply(doc, make(opened.pages[0]!.name));
    if (!made.ok) throw new Error(made.refusal);
    then(doc);
    const written = await engine.bake(PdfLiveChanges.encode(doc), markPictures);
    if (!written.ok) throw new Error(written.refusal);
    expect(written.kind).toBe('addition');
    return written.bytes;
  }

  it('lists one more signature, and a mark', async () => {
    expect(await changedAfter(await twiceSignedPdf())).toEqual({ ...NOTHING, signatures: 1 });
    expect(await changedAfter(await signedThenMarkedPdf())).toEqual({
      ...NOTHING,
      marksAdded: [1],
    });
  });

  it('lists a signature put in the empty field that waited for it', async () => {
    const empty = rawPdf(
      [
        ...layeredObjects(),
        '<< /Type /Annot /Subtype /Widget /FT /Sig /T (Approve) /P 3 0 R /Rect [72 300 272 340] >>',
      ].map((object) =>
        object
          .replace('/Fields [11 0 R]', '/Fields [11 0 R 22 0 R]')
          .replace('/Annots [11 0 R 13 0 R 14 0 R]', '/Annots [11 0 R 13 0 R 14 0 R 22 0 R]'),
      ),
    );
    const now = new Date(Date.UTC(2026, 11, 4, 17, 20));
    const read = await readCertificateFile(signerFile(), 'livedoc', now);
    if (!read.ok) throw new Error(read.reason);
    const first = await signWithCertificate(empty, read.signer, { now });
    if (!first.ok) throw new Error(first.reason);
    const waiting = first.bytes;
    const again = await signWithCertificate(waiting, read.signer, {
      now,
      visible: { place: { kind: 'field', name: 'Approve' }, lines: ['Signed by Ada Lovelace'] },
    });
    if (!again.ok) throw new Error(again.reason);
    expect(await changedAfter(again.bytes)).toEqual({ ...NOTHING, signatures: 1 });
    const locked = await signWithCertificate(waiting, read.signer, { now, lock: true });
    if (!locked.ok) throw new Error(locked.reason);
    expect(await changedAfter(locked.bytes)).toEqual({ ...NOTHING, signatures: 1 });
  });

  it('lists every kind of mark, a thread on one, and later changes to them', async () => {
    const every = await baked(
      signed,
      (page) => MARK_KINDS.map((kind, n) => PdfChange.addMark(markOf(kind, page, n)!)),
      (doc) =>
        PdfThreads.begin(
          doc,
          'm-highlight',
          {
            id: 'c1',
            text: 'Why?',
            at: MARKED_AT,
            author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
          },
          null,
        ),
    );
    const changes = (await changedAfter(every)) as LaterChanges;
    expect(changes).toMatchObject({ ...NOTHING, marksAdded: expect.anything() });
    expect(changes.marksAdded.length).toBeGreaterThanOrEqual(MARK_KINDS.length);
  });

  it('lists a filled field, and a picture put in one', async () => {
    const filled = await baked(await signedCopy(fieldsPdf()), () => [
      PdfChange.fill({ field: 'name', value: 'Grace', by: 'Ada', at: MARKED_AT }),
    ]);
    expect(await changedAfter(filled)).toEqual({ ...NOTHING, fieldsFilled: 1 });
    const pictured = await baked(await signedCopy(picturePdf()), () => [
      PdfChange.fill({
        field: 'photo',
        value: '',
        by: 'Ada',
        at: MARKED_AT,
        picture: { key: PHOTO_KEY, type: 'png', width: 4, height: 2 },
      }),
    ]);
    expect(await changedAfter(pictured)).toEqual({ ...NOTHING, fieldsFilled: 1 });
  });

  it('lists a time stamp, then a mark after it', async () => {
    const authority = await testTimeStampAuthority();
    const stamped = await timeStampDocument(signed, {
      url: 'https://x/',
      fetch: authority.fetch,
    });
    if (!stamped.ok) throw new Error(stamped.reason);
    expect(await changedAfter(stamped.bytes)).toEqual({ ...NOTHING, signatures: 1 });
    const marked = await baked(stamped.bytes, (page) => [
      PdfChange.addMark(
        Mark.shape('rectangle', {
          id: 'm1',
          page,
          colour: '#d93025',
          opacity: 1,
          author: 'Ada',
          createdAt: MARKED_AT,
          rect: [72, 400, 172, 440],
          width: 2,
          fill: null,
        } as never)!,
      ),
    ]);
    expect(await changedAfter(marked)).toEqual({ ...NOTHING, marksAdded: [1], signatures: 1 });
  });
});
