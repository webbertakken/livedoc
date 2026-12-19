// organising-pages.md "Combining files": a file is read as it joins; a protected one asks its password, and one that
// asks not to have its pages organised asks its permissions password.
import { describe, expect, it } from 'vitest';
import { noPagesPdf, protectedPdf, textPdf } from '../testing/fixtures';
import { pdfFileFacts } from './pdf-file-facts';

describe('pdfFileFacts', () => {
  it('reads how many pages a file has', async () => {
    expect(await pdfFileFacts(await textPdf(3), null)).toEqual({ kind: 'read', pages: 3 });
  });

  it('asks a protected file\u2019s open password, until it is given', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    expect(await pdfFileFacts(file, null)).toEqual({ kind: 'locked', asks: 'open' });
    expect(await pdfFileFacts(file, 'wrong')).toEqual({ kind: 'locked', asks: 'open' });
    expect(await pdfFileFacts(file, 'open sesame')).toEqual({ kind: 'read', pages: 2 });
  });

  it('asks the permissions password of a file that asks not to have its pages organised', async () => {
    const file = await protectedPdf({ ownerPassword: 'owner', permissions: { assemble: false } });
    expect(await pdfFileFacts(file, null)).toEqual({ kind: 'locked', asks: 'permissions' });
    expect(await pdfFileFacts(file, 'wrong')).toEqual({ kind: 'locked', asks: 'permissions' });
    expect(await pdfFileFacts(file, 'owner')).toEqual({ kind: 'read', pages: 2 });
  });

  it('is unreadable where the bytes are no PDF, or one without pages', async () => {
    expect(await pdfFileFacts(new Uint8Array([1, 2, 3]), null)).toEqual({ kind: 'unreadable' });
    expect(await pdfFileFacts(noPagesPdf(), null)).toEqual({ kind: 'unreadable' });
  });
});
