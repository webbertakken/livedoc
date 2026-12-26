// signing.md "The signed file is checked by the room": what follows the bake is a signature and nothing else, judged
// as PDF readers judge the changes allowed after signing; "Limits": PDF_SIGNATURE_ADDITION_MAX_BYTES.
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { PDF_SIGNATURE_ADDITION_MAX_BYTES } from '../limits';
import { fieldsPdf, fillablePdf, rawPdf, textPdf } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { judgeSignatureTail } from './signature-tail';

type Signer = Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
let signer: Signer;

beforeAll(async () => {
  const file = new Uint8Array(
    readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)),
  );
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

async function signed(bake: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const made = await signWithCertificate(bake, signer, { reason: 'I approve', now: NOW });
  if (!made.ok) throw new Error(made.reason);
  return made.bytes;
}

const tailOf = (bake: Uint8Array, file: Uint8Array) => file.subarray(bake.length);
const judged = async (bake: Uint8Array<ArrayBuffer>, file: Uint8Array) =>
  judgeSignatureTail(bake, tailOf(bake, file));

const lastStartxref = (bytes: Uint8Array) =>
  Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(new TextDecoder().decode(bytes.slice(-200)))![1]);

/** The range a signature written by hand leaves to be filled in, each number ten digits wide. */
const RANGE_TO_FILL = `[0 ${['0', '0', '0'].map((n) => n.padStart(10, '0')).join(' ')}]`;

/** `file` with the range to fill of the signature written in it after `from` covering the file but its bytes. */
function covering(file: Uint8Array, from: number): Uint8Array {
  const text = Buffer.from(file).toString('latin1');
  const at = text.indexOf(RANGE_TO_FILL, from);
  if (at === -1) return file;
  const first = text.indexOf('<', text.indexOf('/Contents', at));
  const second = text.indexOf('>', first) + 1;
  const numbers = [first, second, file.length - second].map((n) => String(n).padStart(10, '0'));
  const range = `[0 ${numbers.join(' ')}]`;
  return new Uint8Array(
    Buffer.from(text.slice(0, at) + range + text.slice(at + range.length), 'latin1'),
  );
}

/**
 * `base` with one incremental update written by hand: each object at its own entry, a table, and a trailer naming
 * object 1 as the catalogue unless `trailer` says more. `entries` replaces the table's lines.
 */
function appended(
  base: Uint8Array,
  objects: readonly (readonly [number, string])[],
  options: {
    root?: string;
    trailer?: string;
    entries?: string;
    size?: number;
    after?: string;
  } = {},
): Uint8Array {
  let body = '\n';
  const offsets: [number, number][] = [];
  for (const [number, text] of objects) {
    offsets.push([number, base.length + body.length]);
    body += `${number} 0 obj\n${text}\nendobj\n`;
  }
  const xref = base.length + body.length;
  body += 'xref\n0 1\n0000000000 65535 f \n';
  body +=
    options.entries ??
    offsets.map(([n, at]) => `${n} 1\n${String(at).padStart(10, '0')} 00000 n \n`).join('');
  const size = options.size ?? Math.max(5, ...objects.map(([n]) => n + 1));
  body += `trailer\n<< /Size ${size} ${options.root ?? '/Root 1 0 R'} /Prev ${lastStartxref(base)} ${options.trailer ?? ''} >>\n`;
  body += `startxref\n${xref}\n%%EOF\n${options.after ?? ''}`;
  const tail = new TextEncoder().encode(body);
  const out = new Uint8Array(base.length + tail.length);
  out.set(base);
  out.set(tail, base.length);
  return covering(out, base.length);
}

/**
 * `base` with one incremental update listed by a cross-reference stream (W [1 4 2]); `packed` deflates it behind the
 * PNG Up predictor; `type` is each object's entry type.
 */
function streamed(
  base: Uint8Array,
  objects: readonly (readonly [number, string])[],
  packed: boolean,
  type = 1,
): Uint8Array {
  let body = '\n';
  const rows: [number, number, number][] = [];
  for (const [number, text] of objects) {
    rows.push([number, type, base.length + body.length]);
    body += `${number} 0 obj\n${text}\nendobj\n`;
  }
  const own = Math.max(5, ...objects.map(([n]) => n + 1));
  const at = base.length + body.length;
  rows.push([own, 1, at]);
  const raw = rows.flatMap(([, t, offset]) => [
    t,
    ...[24, 16, 8, 0].map((s) => (offset >>> s) & 0xff),
    0,
    0,
  ]);
  const data = packed
    ? deflateSync(
        Uint8Array.from(
          rows.flatMap((_, r) => [
            2,
            ...raw
              .slice(r * 7, r * 7 + 7)
              .map((b, c) => (b - (r > 0 ? raw[(r - 1) * 7 + c]! : 0)) & 0xff),
          ]),
        ),
      )
    : Uint8Array.from(raw);
  const index = rows.map(([n]) => `${n} 1`).join(' ');
  const filter = packed ? '/Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 7 >>' : '';
  const head = `${own} 0 obj\n<< /Type /XRef /Size ${own + 1} /W [1 4 2] /Index [${index}] /Root 1 0 R /Prev ${lastStartxref(base)} ${filter} /Length ${data.length} >>\nstream\n`;
  const end = `\nendstream\nendobj\nstartxref\n${at}\n%%EOF\n`;
  const parts = [base, new TextEncoder().encode(body + head), data, new TextEncoder().encode(end)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return covering(out, base.length);
}

const SIG = `<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange ${RANGE_TO_FILL} /Contents <00> >>`;
const FIELD = (rest = '') =>
  `<< /FT /Sig /T (Signature_1) /V 5 0 R /Type /Annot /Subtype /Widget /F 132 /P 3 0 R /Rect [0 0 0 0] ${rest} >>`;
const CATALOGUE = (fields: string, more = '') =>
  `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [${fields}] /SigFlags 3 >> ${more} >>`;

describe('a genuine signature', () => {
  it('is accepted after a file with no form, one with a form, and one with a filled form', async () => {
    for (const bake of [await textPdf(2), fieldsPdf(), fillablePdf()])
      expect(await judged(bake, await signed(bake))).toEqual({ ok: true });
  });

  it('is accepted listed by a cross-reference stream, plain or packed with a predictor', async () => {
    const objects = [
      [1, CATALOGUE('4 0 R 6 0 R')],
      [5, SIG],
      [6, FIELD()],
    ] as const;
    for (const packed of [false, true])
      expect(await judged(fieldsPdf(), streamed(fieldsPdf(), objects, packed))).toEqual({
        ok: true,
      });
  });

  // signing.md "A signature covers everything but itself": in the room as on the panel.
  it('is refused where it leaves out more than itself, or does not cover the file whole', async () => {
    const written = (signature: string) =>
      appended(fieldsPdf(), [
        [1, CATALOGUE('4 0 R 6 0 R')],
        [5, signature],
        [6, FIELD()],
      ]);
    const refusal = { ok: false, found: 'coverage' };
    const none = SIG.replace(`/ByteRange ${RANGE_TO_FILL}`, '');
    expect(await judged(fieldsPdf(), written(none))).toEqual(refusal);
    const more = written(SIG.replace('<00>', '<00 /Reason (More) >'));
    expect(await judged(fieldsPdf(), more)).not.toEqual({ ok: true });
    const whole = written(SIG);
    const after = new Uint8Array([...whole, 0x0a]);
    expect(await judged(fieldsPdf(), whole)).toEqual({ ok: true });
    expect(await judged(fieldsPdf(), after)).toEqual(refusal);
  });

  it('is refused where its cross-reference stream lists an object as compressed', async () => {
    const file = streamed(fieldsPdf(), [[5, SIG]], false, 2);
    expect(await judged(fieldsPdf(), file)).toEqual({ ok: false, found: 'compressed-object' });
  });

  it('is accepted after another signature, which stays as it was', async () => {
    const first = (await signed(fieldsPdf())) as Uint8Array<ArrayBuffer>;
    expect(await judged(first, await signed(first))).toEqual({ ok: true });
  });

  it('as written by hand: a new field with its value, the form gaining it', async () => {
    const file = appended(fieldsPdf(), [
      [1, CATALOGUE('4 0 R 6 0 R')],
      [5, SIG],
      [6, FIELD()],
    ]);
    expect(await judged(fieldsPdf(), file)).toEqual({ ok: true });
  });
});

// The changes a signature makes where the bake already holds what it changes: an unsigned signature field, a form
// and its fields held as objects of their own, a page's annotations as an object of its own, the DSS.
describe('a signature into what the bake holds', () => {
  const PAGE = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots 6 0 R >>';
  const base = rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm 4 0 R /DSS 8 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Fields 5 0 R /DR << /Font << >> >> >>',
    '[7 0 R]',
    '[7 0 R]',
    '<< /FT /Sig /T (Empty) /Type /Annot /Subtype /Widget /P 3 0 R /Rect [72 72 272 122] >>',
    '<< /Certs [] >>',
    '<< /Length 3 >>\nstream\nabc\nendstream',
  ]);
  const verdict = async (objects: readonly (readonly [number, string])[]) => {
    const judgedTail = await judged(base, appended(base, objects, { size: 14 }));
    return judgedTail.ok ? 'accepted' : judgedTail.found;
  };
  const SIGNED_EMPTY =
    '<< /FT /Sig /T (Empty) /Type /Annot /Subtype /Widget /P 3 0 R /Rect [72 72 272 122] /V 10 0 R /AP << /N 11 0 R >> >>';
  const APPEARANCE =
    '<< /Type /XObject /Subtype /Form /BBox [0 0 200 50] /Length 0 >>\nstream\n\nendstream';
  const NEW_FIELD =
    '<< /FT /Sig /T (Visible) /V 10 0 R /Type /Annot /Subtype /Widget /P 3 0 R /Rect [300 72 500 122] >>';

  it('takes an unsigned signature field gaining its value and appearance', async () => {
    expect(
      await verdict([
        [7, SIGNED_EMPTY],
        [10, SIG],
        [11, APPEARANCE],
      ]),
    ).toBe('accepted');
    const another = SIGNED_EMPTY.replace('/Rect [72 72 272 122]', '/Rect [0 0 612 792]');
    expect(
      await verdict([
        [7, another],
        [10, SIG],
        [11, APPEARANCE],
      ]),
    ).toBe('signature-field');
    const oldValue = SIGNED_EMPTY.replace('/V 10 0 R', '/V 8 0 R');
    expect(
      await verdict([
        [7, oldValue],
        [11, APPEARANCE],
      ]),
    ).toBe('signature-field');
  });

  it('takes a new field on the page, the lists of fields and annotations gaining it', async () => {
    expect(
      await verdict([
        [5, '[7 0 R 12 0 R]'],
        [6, '[7 0 R 12 0 R]'],
        [12, NEW_FIELD],
        [10, SIG],
      ]),
    ).toBe('accepted');
    // A widget on the page that is no new field's.
    const orphan = '<< /Type /Annot /Subtype /Widget /Parent 7 0 R /P 3 0 R /Rect [0 0 612 792] >>';
    expect(
      await verdict([
        [6, '[7 0 R 12 0 R]'],
        [12, orphan],
      ]),
    ).toBe('widget');
    // An old annotation dropped from the page.
    expect(
      await verdict([
        [6, '[9 0 R]'],
        [12, NEW_FIELD],
        [10, SIG],
      ]),
    ).toBe('annotations');
  });

  it('takes the form’s signature flags and the DSS changing, and nothing else of the form', async () => {
    expect(
      await verdict([
        [4, '<< /Fields 5 0 R /DR << /Font << >> >> /SigFlags 3 >>'],
        [8, '<< /Certs [13 0 R] >>'],
      ]),
    ).toBe('accepted');
    expect(await verdict([[4, '<< /Fields 5 0 R /DR << /Font << /F1 3 0 R >> >> >>']])).toBe(
      'form',
    );
    expect(await verdict([[4, '<< /Fields 5 0 R /DR << /Font << >> >> /SigFlags 7 >>']])).toBe(
      'form',
    );
    expect(
      await verdict([[4, '<< /Fields 5 0 R /DR << /Font << >> >> /NeedAppearances true >>']]),
    ).toBe('form');
    expect(await verdict([[4, '<< /Fields [7 0 R] /DR << /Font << >> >> >>']])).toBe('fields');
    expect(
      await verdict([[1, '<< /Type /Catalog /Pages 2 0 R /AcroForm 10 0 R /DSS 8 0 R >>']]),
    ).toBe('catalogue');
  });

  it('refuses a stream of the bake changed, and takes an object of the bake written the same', async () => {
    expect(await verdict([[9, '<< /Length 3 >>\nstream\nxyz\nendstream']])).toBe('changed-object');
    expect(await verdict([[2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>']])).toBe('accepted');
  });
});

describe('an addition that is more than a signature', () => {
  const base = fieldsPdf();
  const refused = async (file: Uint8Array) => {
    const judgedTail = await judged(base, file);
    return judgedTail.ok ? 'accepted' : judgedTail.found;
  };

  it('is refused where it changes a page’s content', async () => {
    const page =
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R] /Contents 7 0 R >>';
    const content = '<< /Length 16 >>\nstream\n0 0 612 792 re f\nendstream';
    expect(
      await refused(
        appended(base, [
          [3, page],
          [7, content],
        ]),
      ),
    ).toBe('page');
  });

  it('is refused where it adds an annotation to a page', async () => {
    const page = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 7 0 R] >>';
    const square = '<< /Type /Annot /Subtype /Square /Rect [0 0 612 792] /C [1 1 1] >>';
    expect(
      await refused(
        appended(base, [
          [3, page],
          [7, square],
        ]),
      ),
    ).toBe('widget');
  });

  it('is refused where its widget carries an action, or its new field is no signature field', async () => {
    const action = FIELD('/A << /S /JavaScript /JS (app.alert(1)) >>');
    expect(
      await refused(
        appended(base, [
          [1, CATALOGUE('4 0 R 6 0 R')],
          [5, SIG],
          [6, action],
        ]),
      ),
    ).toBe('signature-field');
    const text = '<< /FT /Tx /T (more) /V (x) /Subtype /Widget /P 3 0 R /Rect [0 0 0 0] >>';
    expect(
      await refused(
        appended(base, [
          [1, CATALOGUE('4 0 R 6 0 R')],
          [6, text],
        ]),
      ),
    ).toBe('signature-field');
  });

  it('is refused where it changes a field’s value, the catalogue, or the form’s appearances', async () => {
    const field =
      '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Eve) /Rect [72 700 272 720] /P 3 0 R >>';
    expect(await refused(appended(base, [[4, field]]))).toBe('changed-object');
    expect(
      await refused(
        appended(base, [[1, CATALOGUE('4 0 R', '/OpenAction << /S /JavaScript /JS (x) >>')]]),
      ),
    ).toBe('catalogue');
    const needs =
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] /NeedAppearances true >> >>';
    expect(await refused(appended(base, [[1, needs]]))).toBe('form');
    const dropped = '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R] /SigFlags 3 >> >>';
    expect(
      await refused(
        appended(base, [
          [1, dropped],
          [5, SIG],
          [6, FIELD()],
        ]),
      ),
    ).toBe('fields');
  });

  it('is refused where it deletes an object, or lists one in the bake', async () => {
    const free = '4 1\n0000000000 00001 f \n';
    expect(await refused(appended(base, [], { entries: free }))).toBe('deleted');
    const into = '4 1\n0000000009 00000 n \n';
    expect(await refused(appended(base, [[4, '<< >>']], { entries: into }))).toBe('xref-into-bake');
  });

  it('is refused where an object is unlisted, or numbered within the bake that the bake lacks', async () => {
    expect(await refused(appended(base, [[7, '<< >>']], { entries: '' }))).toBe('unlisted-object');
    // The bake says it numbers nine objects and holds four: a fifth is no new object.
    const roomy = appended(base, [], { size: 9 }) as Uint8Array<ArrayBuffer>;
    const judgedTail = await judged(roomy, appended(roomy, [[6, '<< >>']], { size: 9 }));
    expect(judgedTail).toEqual({ ok: false, found: 'reused-number' });
  });

  it('is refused where its trailer names another catalogue or says more', async () => {
    expect(await refused(appended(base, [], { root: '/Root 3 0 R' }))).toBe('trailer');
    expect(await refused(appended(base, [], { trailer: '/Encrypt 3 0 R' }))).toBe('trailer');
  });

  it('reads what follows its end as the next revision, a revision unended refused', async () => {
    expect(await refused(appended(base, [], { after: '1 0 obj << >> endobj\n' }))).toBe(
      'startxref',
    );
    expect(await refused(appended(base, [], { after: '%%EOF\n' }))).toBe('startxref');
  });

  it('judges a second revision against the file before it, and refuses a third', async () => {
    const once = appended(base, [
      [1, CATALOGUE('4 0 R 6 0 R')],
      [5, SIG],
      [6, FIELD()],
    ]);
    // Verification information: the catalogue gaining its DSS, all else new.
    const verified = appended(once, [
      [1, CATALOGUE('4 0 R 6 0 R', '/DSS 7 0 R')],
      [7, '<< /Certs [] >>'],
    ]);
    expect(await judged(base, verified)).toEqual({ ok: true });
    // A field the first revision did not touch, changed by the second.
    expect(await refused(appended(once, [[4, '<< >>']]))).toBe('changed-object');
    const third = appended(verified, [[8, '<< >>']], { size: 9 });
    expect(await refused(third)).toBe('revisions');
  });

  it('is refused past PDF_SIGNATURE_ADDITION_MAX_BYTES', async () => {
    const tail = new Uint8Array(PDF_SIGNATURE_ADDITION_MAX_BYTES + 1);
    expect(await judgeSignatureTail(base, tail)).toEqual({ ok: false, found: 'too-large' });
  });

  it('is refused where its cross-reference section is missing, unended, or a stream it cannot read', async () => {
    const raw = async (tail: string) => {
      const judgedTail = await judgeSignatureTail(base, new TextEncoder().encode(tail));
      return judgedTail.ok ? 'accepted' : judgedTail.found;
    };
    expect(await raw('\n5 0 obj\n<< >>\nendobj\nstartxref\n9\n%%EOF\n')).toBe('no-xref');
    expect(await raw('\n5 0 obj\n<< >>\nendobj\n')).toBe('startxref');
    expect(await raw('\nxref\n0 1\n0000000000 65535 x \ntrailer\n<< >>\n')).toBe('xref');
    const xrefStream = (dict: string, body = '\u0001\u0000') =>
      `\n5 0 obj\n<< /Type /XRef ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\nstartxref\n${base.length + 1}\n%%EOF\n`;
    expect(await raw(xrefStream('/W [1 1]'))).toBe('xref-stream');
    expect(await raw(xrefStream('/W [1 1 0] /Index [5 1] /Filter /LZWDecode'))).toBe('xref-stream');
    expect(
      await raw(xrefStream('/W [1 1 0] /Index [5 1] /DecodeParms << /Predictor 12 /Columns 3 >>')),
    ).toBe('xref-stream');
    expect(await raw(xrefStream('/W [1 1 0] /Index [5 1] /Filter /FlateDecode'))).toBe(
      'xref-stream',
    );
    expect(await raw(xrefStream('/W [1 1 0] /Index [5 2]'))).toBe('xref-stream');
  });

  it('is refused where it is no PDF syntax at all', async () => {
    const bake = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [] /Count 0 >>',
    ]);
    expect(await judgeSignatureTail(bake, new TextEncoder().encode('\n<< ]'))).toMatchObject({
      ok: false,
    });
  });
});

describe('a signature into a field whose widget is apart from it', () => {
  const base = rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [5 0 R] >>',
    '<< /FT /Sig /T (Approval) /Kids [5 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /Parent 4 0 R /P 3 0 R /Rect [72 72 272 122] >>',
  ]);
  const verdict = async (objects: readonly (readonly [number, string])[]) => {
    const judgedTail = await judged(base, appended(base, objects, { size: 9 }));
    return judgedTail.ok ? 'accepted' : judgedTail.found;
  };
  const SIGNED = '<< /FT /Sig /T (Approval) /Kids [5 0 R] /V 6 0 R /Lock << /Action /All >> >>';
  const WIDGET = (more: string) =>
    `<< /Type /Annot /Subtype /Widget /Parent 4 0 R /P 3 0 R /Rect [72 72 272 122] ${more} >>`;
  const APPEARANCE =
    '<< /Type /XObject /Subtype /Form /BBox [72 72 272 122] /Length 0 >>\nstream\n\nendstream';

  it('takes the widget gaining its appearance as its field gains a signature', async () => {
    expect(
      await verdict([
        [4, SIGNED],
        [5, WIDGET('/AP << /N 7 0 R >>')],
        [6, SIG],
        [7, APPEARANCE],
      ]),
    ).toBe('accepted');
  });

  it('refuses the widget gaining more than its appearance, or an appearance with its field unsigned', async () => {
    expect(
      await verdict([
        [4, SIGNED],
        [5, WIDGET('/AP << /N 7 0 R >> /Rect [0 0 612 792]').replace('/Rect [72 72 272 122] ', '')],
        [6, SIG],
        [7, APPEARANCE],
      ]),
    ).toBe('widget');
    expect(
      await verdict([
        [5, WIDGET('/AP << /N 7 0 R >>')],
        [7, APPEARANCE],
      ]),
    ).toBe('widget');
  });

  it('refuses the field gaining an appearance or a lock with no signature', async () => {
    expect(
      await verdict([[4, '<< /FT /Sig /T (Approval) /Kids [5 0 R] /Lock << /Action /All >> >>']]),
    ).toBe('signature-field');
  });
});
