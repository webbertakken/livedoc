import { describe, expect, it } from 'vitest';
import { createApiClient } from '@livedoc/api-client';
import { PDF_MCP_IMPORT_MAX_BYTES } from '@livedoc/pdf-documents';
import { importPdf, pdfBytesOfBase64 } from './import-pdf';
import { pdfFileName } from './pdf-document-calls';

// docs/specs/035-pdf-documents/agents.md "Importing": checked to be a PDF, stored first, then one PDF document naming
// it; each refusal named, making nothing.

const PDF = Uint8Array.from(new TextEncoder().encode('%PDF-1.7\n%%EOF\n'));

type Asked = { method: string; path: string; body: string };

function contextOf(answer: (asked: Asked) => Response | Promise<Response>) {
  const asked: Asked[] = [];
  const lines: string[] = [];
  let n = 0;
  const api = createApiClient({
    baseUrl: 'https://docs.nu/api',
    fetch: async (request) => {
      const url = new URL(request.url);
      const one = {
        method: request.method,
        path: url.pathname.replace(/^\/api/, ''),
        body: request.method === 'POST' ? await request.text() : '',
      };
      asked.push(one);
      return answer(one);
    },
    headers: () => ({}),
  });
  const ctx = { api, log: (line: string) => lines.push(line), newId: () => `id-${++n}` };
  return { ctx, asked, lines };
}

const stores = (asked: Asked) =>
  asked.method === 'GET' ? Response.json({ held: false }) : Response.json({ ok: true });

describe('importPdf', () => {
  it('stores the bytes and makes one document with one PDF tab, tagged with its client', async () => {
    const { ctx, asked, lines } = contextOf(stores);
    const made = await importPdf(ctx, { bytes: PDF, fileName: 'Lease 2026.pdf' }, 'cli');
    expect(made).toEqual({
      ok: true,
      documentId: 'id-1',
      tabId: 'id-2',
      name: 'Lease 2026',
      size: PDF.length,
    });
    expect(asked.map((a) => `${a.method} ${a.path.split('/').slice(0, 2).join('/')}`)).toEqual([
      'GET /files',
      'PUT /files',
      'POST /documents',
    ]);
    expect(JSON.parse(asked[2]!.body)).toMatchObject({
      id: 'id-1',
      name: 'Lease 2026',
      source: 'cli',
      tabs: [{ id: 'id-2', kind: 'pdf', name: 'Lease 2026', size: PDF.length, elements: [] }],
    });
    expect(lines).toContain(`[pdf] import bytes=${PDF.length} held=no door=cli`);
  });

  it('names it as asked, else Untitled PDF, and says when the bytes were held', async () => {
    const held = contextOf((a) => Response.json(a.method === 'GET' ? { held: true } : {}));
    expect(await importPdf(held.ctx, { bytes: PDF, name: '  Signed ' }, 'mcp')).toMatchObject({
      name: 'Signed',
    });
    expect(held.lines.at(-1)).toBe(`[pdf] import bytes=${PDF.length} held=yes door=mcp`);
    const untitled = contextOf(stores);
    expect(await importPdf(untitled.ctx, { bytes: PDF }, 'mcp')).toMatchObject({
      name: 'Untitled PDF',
    });
  });

  it('refuses what is not a PDF and what is past the cap, asking nothing', async () => {
    const { ctx, asked, lines } = contextOf(stores);
    expect(await importPdf(ctx, { bytes: new Uint8Array([1, 2, 3]) }, 'cli')).toEqual({
      ok: false,
      code: 'not_a_pdf',
      message: 'Those bytes are not a PDF.',
    });
    const huge = { byteLength: 100_000_001 } as Uint8Array<ArrayBuffer>;
    expect(await importPdf(ctx, { bytes: huge }, 'cli')).toMatchObject({ code: 'file_too_large' });
    expect(asked).toEqual([]);
    expect(lines).toEqual([
      '[pdf] import-refused name=not_a_pdf',
      '[pdf] import-refused name=file_too_large',
    ]);
  });

  it('names a refusal of the api, of a known name or any other, making nothing after', async () => {
    const usage = contextOf((a) =>
      a.method === 'GET'
        ? Response.json({ held: false })
        : Response.json({ error: 'usage_exceeded' }, { status: 413 }),
    );
    expect(await importPdf(usage.ctx, { bytes: PDF }, 'cli')).toEqual({
      ok: false,
      code: 'usage_exceeded',
      message: "This file doesn't fit in the file storage that is left.",
    });
    expect(usage.asked.some((a) => a.method === 'POST')).toBe(false);
    const unnamed = contextOf((a) =>
      a.method === 'POST' ? new Response('no', { status: 409 }) : stores(a),
    );
    expect(await importPdf(unnamed.ctx, { bytes: PDF }, 'cli')).toEqual({
      ok: false,
      code: 'http_409',
      message: 'The api refused the PDF (http_409).',
    });
    const storage = contextOf(() => Response.json({ error: 'files_unavailable' }, { status: 503 }));
    expect(await importPdf(storage.ctx, { bytes: PDF }, 'cli')).toMatchObject({
      code: 'files_unavailable',
    });
  });

  it('throws a server failure, a refused credential and a failure that is not the api’s', async () => {
    const down = contextOf(() => new Response('down', { status: 502 }));
    await expect(importPdf(down.ctx, { bytes: PDF }, 'cli')).rejects.toMatchObject({
      status: 502,
    });
    const signedOut = contextOf(() => Response.json({ error: 'unauthorized' }, { status: 401 }));
    await expect(importPdf(signedOut.ctx, { bytes: PDF }, 'cli')).rejects.toMatchObject({
      status: 401,
    });
    const broken = contextOf(() => {
      throw new TypeError('network');
    });
    await expect(importPdf(broken.ctx, { bytes: PDF }, 'cli')).rejects.toThrow();
  });
});

describe('pdfBytesOfBase64', () => {
  it('decodes base64 across line breaks', () => {
    expect(pdfBytesOfBase64(btoa('%PDF-1.7').replace(/(.{4})/g, '$1\n'))).toEqual({
      ok: true,
      bytes: Uint8Array.from(new TextEncoder().encode('%PDF-1.7')),
    });
  });

  it('holds the bytes to the cap before decoding, counting the padding', () => {
    // Base64 of exactly `bytes` bytes: whole groups of four, the last padded.
    const of = (bytes: number) => {
      const pad = (3 - (bytes % 3)) % 3;
      return 'A'.repeat(Math.ceil(bytes / 3) * 4 - pad) + '='.repeat(pad);
    };
    for (const bytes of [PDF_MCP_IMPORT_MAX_BYTES - 1, PDF_MCP_IMPORT_MAX_BYTES])
      expect(pdfBytesOfBase64(of(bytes))).toMatchObject({ ok: true });
    for (const bytes of [PDF_MCP_IMPORT_MAX_BYTES + 1, PDF_MCP_IMPORT_MAX_BYTES + 2])
      expect(pdfBytesOfBase64(of(bytes))).toMatchObject({ ok: false, code: 'file_too_large' });
  });

  it('refuses text that is not base64', () => {
    expect(pdfBytesOfBase64('%%%')).toEqual({
      ok: false,
      code: 'invalid_value',
      message: 'data is the PDF as base64.',
    });
  });
});

describe('pdfFileName', () => {
  it('names the file as File › Download does', () => {
    expect(pdfFileName('Lease: 2026')).toBe('Lease 2026.pdf');
    expect(pdfFileName('')).toBe('Untitled PDF.pdf');
  });
});
