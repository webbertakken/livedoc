// docs/specs/035-pdf-documents/performance.md "Where the engine runs": the reader's own Worker, as its config and the
// api's say it: bound by name, holding object storage and nothing else, with an end to its processor time.
import '../test-pdf-engine';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import PdfReaderWorker from './index';

const config = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../${name}`, import.meta.url).href), 'utf8').replace(
    /^\s*#.*$/gm,
    '',
  );

describe('the PDF reader’s Worker', () => {
  it('is the one the api binds', () => {
    const name = /^name = "([^"]+)"$/m.exec(config('pdf-reader.toml'))?.[1];
    expect(config('wrangler.toml')).toContain(`binding = "PDF_READER"\nservice = "${name}"`);
  });

  it('holds the files’ bucket and nothing else, at no address, with an end to its time', () => {
    const own = config('pdf-reader.toml');
    const tables = [...own.matchAll(/^\[+([^\]]+)\]+$/gm)].map(([, table]) => table);
    expect(tables.sort()).toEqual([
      'limits',
      'observability',
      'observability.issues',
      'observability.logs',
      'r2_buckets',
    ]);
    expect(own).toMatch(/^workers_dev = false$/m);
    expect(own).toMatch(/^preview_urls = false$/m);
  });

  it('answers a file that is not there, storage that is away, and no request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bucket = testFilesBucket();
    const worker = new PdfReaderWorker({} as ExecutionContext, { FILES: bucket });
    const blob = 'a'.repeat(64) as Parameters<typeof worker.text>[0]['blob'];
    const slice = { from: 0, most: 1 };
    expect(await worker.text({ blob, object: 'gone' }, slice)).toMatchObject({
      refusal: 'pdf_unreadable',
      found: 'stored-file-missing',
    });
    vi.spyOn(bucket, 'get').mockRejectedValue(new Error('storage is away'));
    expect(await worker.text({ blob, object: 'any' }, slice)).toMatchObject({
      refusal: 'files_unavailable',
    });
    expect(worker.fetch().status).toBe(404);
  });
});
