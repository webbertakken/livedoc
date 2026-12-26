// signing.md "A time stamp alone": the bake time-stamped as an addition, an invisible field of its own (Timestamp_<n>),
// no signer; intact by LiveDoc's check, which reads its authority and time; sound to qpdf; judged a signature and
// nothing else by the room. An authority that does not answer refuses it as `no_answer`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  readerWasm,
  TEST_TIME_STAMP_AUTHORITY,
  testTimeStampAuthority,
  textPdf,
} from '../testing/fixtures';
import { checkSignatures } from './check-signature';
import { signatureCoverage, signedContent } from './signature-coverage';
import { timeStampDocument } from './document-time-stamp';
import { PdfReader, startReader } from './reader';
import { judgeSignatureTail } from './signature-tail';
import { timeStampOf } from './time-stamp-check';

const RELAY = 'https://docs.example/api/pdf/time-stamp';

describe('a time stamp alone', () => {
  it('time-stamps the file as an addition, intact, read as the authority’s, and judged a signature', async () => {
    const authority = await testTimeStampAuthority();
    const stored = await textPdf(1);
    const stamped = await timeStampDocument(stored, { url: RELAY, fetch: authority.fetch });
    if (!stamped.ok) throw new Error(stamped.reason);
    expect(stamped.level).toBe('time-stamp');
    expect(stamped.bytes.subarray(0, stored.length)).toEqual(stored);

    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(stamped.bytes);
    const held = reader.signatures();
    reader.close();
    expect(held).toHaveLength(1);
    expect(held[0]!.read.encoding).toBe('ETSI.RFC3161');
    const added = new TextDecoder('latin1').decode(stamped.bytes.subarray(stored.length));
    expect(added).toContain('/T (Timestamp_1)');
    expect(added).toContain('/Type /DocTimeStamp');
    expect(await checkSignatures(held, stamped.bytes, 1)).toEqual(['intact']);
    const covered = signedContent(
      signatureCoverage(held[0]!.read.byteRange, stamped.bytes)!,
      stamped.bytes,
    );
    expect(await timeStampOf(held[0]!.contents!, held[0]!.read.encoding, covered)).toMatchObject({
      checked: true,
      authority: TEST_TIME_STAMP_AUTHORITY,
    });

    const file = join(mkdtempSync(join(tmpdir(), 'pdf-doc-time-stamp-')), 'stamped.pdf');
    writeFileSync(file, stamped.bytes);
    try {
      execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    expect(await judgeSignatureTail(stored, stamped.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
  });

  it('says a changed file is changed, and refuses as no_answer where the authority does not answer', async () => {
    const authority = await testTimeStampAuthority();
    const stored = await textPdf(1);
    const stamped = await timeStampDocument(stored, { url: RELAY, fetch: authority.fetch });
    if (!stamped.ok) throw new Error(stamped.reason);
    const spoilt = stamped.bytes.slice();
    // A byte of the header's binary comment, inside the range the time stamp covers.
    spoilt[10] = spoilt[10]! ^ 1;
    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(spoilt);
    const held = reader.signatures();
    reader.close();
    expect(await checkSignatures(held, spoilt, 1)).toEqual(['changed']);

    const failing = vi.fn(async () => new Response('busy', { status: 502 }));
    expect(await timeStampDocument(stored, { url: RELAY, fetch: failing })).toEqual({
      ok: false,
      reason: 'no_answer',
    });
  });
});
