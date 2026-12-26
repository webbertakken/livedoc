// 035-pdf-documents/agents.md "How each view reads": one header line, then each view's lines; a page range for `text`
// and `find`; refs as the shortest start of a mark's id no other shares; a budget keeping whole lines.
import type { PdfAgentReading } from '@livedoc/pdf-documents';
import { describe, expect, it } from 'vitest';
import { isPdfViewName, pagesIn, pdfView, type PdfViewInput } from './pdf-views';

const reading: PdfAgentReading = {
  version: '1.7',
  bytes: 2_516_582,
  properties: { title: 'Contract', author: 'Ada', subject: '' },
  pages: [
    {
      number: 1,
      label: null,
      text: 'Terms of supply\nPayment within 30 days',
      recognised: false,
      scan: false,
    },
    { number: 2, label: 'ii', text: 'Signatures follow.', recognised: false, scan: false },
    { number: 3, label: null, text: 'Résumé scanned', recognised: true, scan: false },
    { number: 4, label: null, text: '', recognised: false, scan: true },
  ],
  outline: [
    { title: 'Terms', depth: 0, page: 1 },
    { title: 'Payment', depth: 1, page: 1 },
    { title: 'Website', depth: 0, page: null },
  ],
  fields: [
    {
      name: 'city',
      type: 'dropdown',
      value: 'Delft',
      filled: true,
      page: 1,
      required: true,
      readOnly: false,
      options: ['Delft', 'Leiden'],
    },
    {
      name: 'agree',
      type: 'tick-box',
      value: 'off',
      filled: false,
      page: 2,
      required: false,
      readOnly: true,
      options: [],
    },
    {
      name: 'sign',
      type: 'signature',
      value: 'not signed',
      filled: false,
      page: 2,
      required: false,
      readOnly: false,
      options: [],
    },
  ],
  marks: [
    {
      id: 'a1b2c3d4-1',
      kind: 'Highlight',
      page: 1,
      top: 700,
      text: 'Payment within 30 days',
      author: 'Ada',
      fromFile: false,
      thread: 'open',
    },
    {
      id: 'a1b2c3d4-2',
      kind: 'Note',
      page: 2,
      top: 300,
      text: '',
      author: 'Grace',
      fromFile: false,
      thread: null,
    },
    {
      id: 'o:12',
      kind: 'square',
      page: 2,
      top: 200,
      text: 'Check',
      author: 'Lin',
      fromFile: true,
      thread: 'resolved',
    },
  ],
  threads: [
    {
      mark: 'a1b2c3d4-1',
      page: 1,
      anchor: 'Payment within 30 days',
      resolved: false,
      comments: [{ author: 'Ada', at: Date.UTC(2026, 11, 22, 9, 30), words: 'Is 30 right?' }],
    },
  ],
  signatures: [
    {
      signer: 'Grace Hopper',
      time: 'D:20261201120000Z',
      covers: 'earlier-state',
      check: 'intact',
      certifies: 'fields',
    },
  ],
};

const input: PdfViewInput = { name: 'Contract', rev: 41, reading, notBaked: null };

const view = (...args: Parameters<typeof pdfView>) => {
  const answer = pdfView(...args);
  if (!answer.ok) throw new Error(answer.message);
  return answer.text.split('\n');
};

describe('a PDF view', () => {
  it('opens with the header: name, pages, version, size and revision', () => {
    expect(view('overview', input)[0]).toBe('pdf "Contract" · 4 pages · PDF 1.7 · 2.4 MB · rev 41');
  });

  it('says in its header why the live changes are not in the text, where the room could not bake', () => {
    expect(view('overview', { ...input, notBaked: 'calculated' })[0]).toMatch(
      / · live changes not in the text: calculated$/,
    );
  });

  it('overview: counts signatures, scans, marks, threads and fields, then the file’s properties', () => {
    expect(view('overview', input).slice(1)).toEqual([
      'signed 1 · scanned 2 (1 recognised)',
      '3 marks · threads 1 open of 1 · fields 1 filled of 3',
      'title "Contract"',
      'author "Ada"',
    ]);
  });

  it('outline: a bookmark a line, two spaces a level, with its page or nowhere', () => {
    expect(view('outline', input).slice(1)).toEqual([
      '"Terms" → page 1',
      '  "Payment" → page 1',
      '"Website" → nowhere',
    ]);
    expect(view('outline', { ...input, reading: { ...reading, outline: [] } })[1]).toBe(
      'no bookmarks',
    );
  });

  it('text: each page under its heading, its label, recognised text and a scan said', () => {
    expect(view('text', input).slice(1)).toEqual([
      '## Page 1',
      'Terms of supply',
      'Payment within 30 days',
      '',
      '## Page 2 (ii)',
      'Signatures follow.',
      '',
      '## Page 3 · recognised text',
      'Résumé scanned',
      '',
      '## Page 4',
      '(No text: a scan, not recognised)',
      '',
    ]);
  });

  it('text: reads a page range, and says (No text) for an empty page', () => {
    expect(view('text', input, { pages: '2-3' }).filter((line) => line.startsWith('## '))).toEqual([
      '## Page 2 (ii)',
      '## Page 3 · recognised text',
    ]);
    const blank = { ...reading, pages: [{ ...reading.pages[0]!, text: '  ' }] };
    expect(view('text', { ...input, reading: blank })[2]).toBe('(No text)');
  });

  it('refuses a page range it cannot read, or past the document, in words', () => {
    expect(pdfView('text', input, { pages: 'two' })).toMatchObject({ ok: false });
    expect(pdfView('text', input, { pages: '9' })).toEqual({
      ok: false,
      message: 'the document has 4 pages; page 9 is none of them',
    });
    expect(pagesIn('3-99', 4)).toEqual({ ok: true, from: 3, to: 4 });
    expect(pagesIn('5-3', 9)).toMatchObject({ ok: false });
  });

  it('fields: name, type, value and page, then required, read-only and options', () => {
    expect(view('fields', input).slice(1)).toEqual([
      '"city" · dropdown · "Delft" · page 1 · required · options "Delft" | "Leiden"',
      '"agree" · tick-box · off · page 2 · read-only',
      '"sign" · signature · not signed · page 2',
    ]);
    expect(view('fields', { ...input, reading: { ...reading, fields: [] } })[1]).toBe('no fields');
  });

  it('marks: ref, kind, page, text, author, thread, and the file’s own said', () => {
    expect(view('marks', input).slice(1)).toEqual([
      'a1b2c3d4-1 Highlight · page 1 · "Payment within 30 days" · "Ada" · thread open',
      'a1b2c3d4-2 Note · page 2 · "Grace"',
      'o:12 square · page 2 · "Check" · "Lin" · thread resolved · the file\'s',
    ]);
    expect(view('marks', { ...input, reading: { ...reading, marks: [] } })[1]).toBe('no marks');
  });

  it('comments: each thread with its anchor and state, its comments indented', () => {
    expect(view('comments', input).slice(1)).toEqual([
      'a1b2c3d4-1 · page 1 · "Payment within 30 days" · open',
      '  "Ada" · 2026-12-22T09:30Z: "Is 30 right?"',
    ]);
    expect(view('comments', { ...input, reading: { ...reading, threads: [] } })[1]).toBe(
      'no comments',
    );
  });

  it('signatures: signer, time, what it covers, its check and what a certification allows', () => {
    expect(view('signatures', input).slice(1)).toEqual([
      '1. "Grace Hopper" · D:20261201120000Z · covers an earlier state · changed since it was signed, the signed version intact · certifies, allowing filling fields',
    ]);
    expect(view('signatures', { ...input, reading: { ...reading, signatures: [] } })[1]).toBe(
      'no signatures',
    );
  });

  it('signatures: intact alone only where it holds for the whole file, else what the check found', () => {
    const said = (over: Partial<(typeof reading.signatures)[number]>) => {
      const signatures = [{ ...reading.signatures[0]!, certifies: null, ...over }];
      return view('signatures', { ...input, reading: { ...reading, signatures } })[1];
    };
    expect(said({ covers: 'whole-file' })).toMatch(/ · covers the whole file · intact$/);
    expect(said({ covers: 'unknown', check: 'unchecked' })).toMatch(
      / · covers nothing known · unchecked$/,
    );
    expect(said({ check: 'changed' })).toMatch(/ · covers an earlier state · changed$/);
  });

  it('find: every occurrence with its page and line, case and accents ignored, then the count', () => {
    expect(view('find', input, { q: 'RESUME' }).slice(1)).toEqual([
      'page 3: "Résumé scanned"',
      '1 match',
    ]);
    expect(view('find', input, { q: 'a', pages: '2' }).at(-1)).toBe('1 match');
    expect(pdfView('find', input, { q: ' ' })).toEqual({
      ok: false,
      message: 'find needs q: what to look for',
    });
  });

  it('keeps whole lines within a budget and says what it left out', () => {
    const answer = pdfView('text', input, { budget: 20 });
    if (!answer.ok) throw new Error(answer.message);
    expect(answer.fit.state).toBe('lines-dropped');
    expect(answer.text.split('\n').at(-1)).toMatch(
      /^… \d+ page lines hidden: livedoc pdf view text --budget \d+$/,
    );
    const mcp = pdfView('text', input, { budget: 20, door: 'mcp' });
    expect(mcp.ok && mcp.text.split('\n').at(-1)).toMatch(/: read_pdf \{"budget":\d+\}$/);
  });

  it('says what a file leaves unnamed, and sizes in bytes and KB', () => {
    const bare: PdfAgentReading = {
      ...reading,
      version: null,
      bytes: 900,
      properties: { title: '', author: '', subject: 'Supply' },
      pages: [{ number: 1, label: null, text: 'One\n\nTwo', recognised: false, scan: false }],
      marks: [{ ...reading.marks[1]!, author: '' }],
      threads: [{ mark: 'gone', page: null, anchor: '', resolved: true, comments: [] }],
      signatures: [{ ...reading.signatures[0]!, time: '', certifies: null }],
    };
    const shown = { ...input, reading: bare };
    expect(view('overview', shown)).toEqual([
      'pdf "Contract" · 1 page · PDF version unnamed · 900 bytes · rev 41',
      'signed 1 · scanned 0 (0 recognised)',
      '1 mark · threads 0 open of 1 · fields 1 filled of 3',
      'subject "Supply"',
    ]);
    expect(view('overview', { ...input, reading: { ...bare, bytes: 4096 } })[0]).toContain(
      ' · 4 KB · ',
    );
    expect(view('text', shown).slice(1, 5)).toEqual(['## Page 1', 'One', '', 'Two']);
    expect(view('marks', shown)[1]).toBe('a1b2 Note · page 2 · "Unknown author"');
    expect(view('comments', shown)[1]).toBe('gone · page unknown · resolved');
    expect(view('signatures', shown)[1]).toBe(
      '1. "Grace Hopper" · no time given · covers an earlier state · changed since it was signed, the signed version intact',
    );
    expect(pdfView('find', input)).toMatchObject({ ok: false });
    expect([isPdfViewName('marks'), isPdfViewName('graph')]).toEqual([true, false]);
  });

  it('answers the reading as JSON beside the text', () => {
    const answer = pdfView('marks', input);
    expect(answer.ok && answer.json).toMatchObject({
      view: 'marks',
      kind: 'pdf',
      name: 'Contract',
      rev: 41,
    });
  });
});
