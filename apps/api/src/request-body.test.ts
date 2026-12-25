import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { MAX_BODY_BYTES, MAX_IMAGE_BYTES } from './limits';
import { bytesUpTo } from '@livedoc/api-schema';
import { bodyCapOf, withCountedBody } from './request-body';
import { docsNu } from './written-rows/test-visitors';

// docs/specs/015-api/api.md "Request bodies": a body that names no length is counted as it comes.

const CHUNK = 1024 * 1024;

/** A body of `chunks` megabytes that says nothing of its length, and how many were taken of it. */
function endless(chunks: number) {
  let taken = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        if (taken >= chunks) controller.close();
        else {
          taken++;
          controller.enqueue(new Uint8Array(CHUNK).fill(32));
        }
      },
    },
    { highWaterMark: 0 },
  );
  return { body, taken: () => taken };
}

const asked = (method: string, path: string, type: string, body: ReadableStream<Uint8Array>) =>
  new Request(`https://docs.test/api${path}`, {
    method,
    headers: { 'Content-Type': type, 'CF-Connecting-IP': '203.0.113.7' },
    body,
    duplex: 'half',
  } as RequestInit);

beforeEach(() => {
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

describe('a body of no declared length', () => {
  it.each([
    ['POST', '/documents', 'application/json', MAX_BODY_BYTES],
    ['PUT', '/documents/none/tabs/t', 'application/json', MAX_BODY_BYTES],
    [
      'POST',
      '/documents/none/text-documents/t/updates',
      'application/octet-stream',
      MAX_BODY_BYTES,
    ],
    ['POST', '/bug-reports', 'application/json', MAX_BODY_BYTES],
    ['POST', '/events', 'application/json', MAX_BODY_BYTES],
    ['POST', '/nowhere', 'text/plain', MAX_BODY_BYTES],
    ['POST', '/images', 'image/png', MAX_IMAGE_BYTES],
  ])('of %s %s is let go at its cap', async (method, path, type, cap) => {
    const { body, taken } = endless(40);

    const answer = await worker.fetch(asked(method, path, type, body), docsNu().net.env);

    expect(answer.status).toBe(413);
    expect(taken() * CHUNK).toBeLessThanOrEqual(cap + 2 * CHUNK);
  });

  it('goes on as it came when it is within its cap', async () => {
    const { body } = endless(2);
    const counted = await withCountedBody(asked('POST', '/documents', 'application/json', body));
    expect((await counted!.arrayBuffer()).byteLength).toBe(2 * CHUNK);
    expect(counted!.headers.get('Content-Type')).toBe('application/json');
  });
});

describe('withCountedBody', () => {
  it('leaves a declared body, no body and a stored file as they are', async () => {
    const declared = new Request('https://docs.test/api/documents', {
      method: 'POST',
      headers: { 'Content-Length': '2' },
      body: '{}',
    });
    expect(await withCountedBody(declared)).toBe(declared);
    const read = new Request('https://docs.test/api/documents');
    expect(await withCountedBody(read)).toBe(read);
    const file = asked('PUT', '/files/key', 'application/pdf', endless(40).body);
    expect(await withCountedBody(file)).toBe(file);
    expect(bodyCapOf('/api/files/key')).toBeNull();
  });
});

describe('bytesUpTo', () => {
  it('reads to the cap and no further', async () => {
    expect((await bytesUpTo(endless(2).body, 2 * CHUNK))!.byteLength).toBe(2 * CHUNK);
    expect(await bytesUpTo(endless(3).body, 2 * CHUNK)).toBeNull();
    expect(await bytesUpTo(null, 1)).toEqual(new Uint8Array());
  });
});
