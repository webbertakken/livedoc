// redaction-and-protection.md "Writing it", "Changing and removing it": a file protected with AES-256 revision 6, its
// permissions as chosen, its metadata left readable where asked, raised to 1.7 with Adobe's extension level 8; a
// protected file changed or made plain only with owner access, or its open password where it limits nothing; the
// protection read back for the dialog.
import { PDF, PdfDict, PdfName, PdfNumber } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import type { ProtectionSettings } from '../protection';
import { protectedPdf, rawPdf, textPdf } from '../testing/fixtures';
import { protectFile, readProtection } from './protect-file';
import { openWriter } from './writer';

const OPEN_ONLY: ProtectionSettings = {
  open: 'open sesame',
  permissions: null,
  choices: { printing: 'allowed', changes: 'any', copying: true },
  encrypts: 'everything',
};

const LIMITED: ProtectionSettings = {
  open: null,
  permissions: 'owner',
  choices: { printing: 'low', changes: 'filling', copying: false },
  encrypts: 'not-metadata',
};

const headerOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 8));

const extensionOf = async (bytes: Uint8Array, password: string) => {
  const pdf = (await openWriter(bytes, password))!;
  const resolve = (ref: Parameters<PDF['getObject']>[0]) => pdf.getObject(ref);
  const adbe = pdf.getCatalog().getDict('Extensions', resolve)?.getDict('ADBE', resolve);
  return {
    base: adbe?.getName('BaseVersion')?.value,
    level: adbe?.getNumber('ExtensionLevel')?.value,
  };
};

describe('protectFile', () => {
  it('asks the open password, encrypted with AES-256 revision 6', async () => {
    const plain = await textPdf(2);
    const written = await protectFile(plain, OPEN_ONLY, null);
    if (!written.ok) throw new Error(written.why);
    expect(await openWriter(written.bytes, null)).toBeNull();
    const pdf = (await openWriter(written.bytes, 'open sesame'))!;
    const security = pdf.getSecurity();
    expect([security.algorithm, security.revision]).toEqual(['AES-256', 6]);
    // Without a permissions password the open password guards the permissions: it limits nothing.
    expect(pdf.getPermissions()).toMatchObject({ modify: true, copy: true, print: true });
    expect(pdf.getPageCount()).toBe(2);
  });

  it('writes the permissions chosen, accessibility kept, and leaves the metadata readable where asked', async () => {
    const written = await protectFile(await textPdf(1), LIMITED, null);
    if (!written.ok) throw new Error(written.why);
    const pdf = (await openWriter(written.bytes, null))!;
    expect(pdf.hasOwnerAccess()).toBe(false);
    expect(pdf.getPermissions()).toMatchObject({
      print: true,
      printHighQuality: false,
      modify: false,
      copy: false,
      annotate: false,
      fillForms: true,
      assemble: false,
      accessibility: true,
    });
    expect(pdf.getSecurity().encryptMetadata).toBe(false);
    expect((await openWriter(written.bytes, 'owner'))!.hasOwnerAccess()).toBe(true);
  });

  it('raises a file below 1.7 to 1.7 with extension level 8, keeping other extensions', async () => {
    const old = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /Extensions << /XYZ << /BaseVersion /1.4 /ExtensionLevel 2 >> >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    ]);
    old.set(new TextEncoder().encode('%PDF-1.4'), 0);
    const written = await protectFile(old, OPEN_ONLY, null);
    if (!written.ok) throw new Error(written.why);
    expect(headerOf(written.bytes)).toBe('%PDF-1.7');
    expect(await extensionOf(written.bytes, 'open sesame')).toEqual({ base: '1.7', level: 8 });
    const pdf = (await openWriter(written.bytes, 'open sesame'))!;
    const resolve = (ref: Parameters<PDF['getObject']>[0]) => pdf.getObject(ref);
    expect(pdf.getCatalog().getDict('Extensions', resolve)?.has('XYZ')).toBe(true);
  });

  it('keeps a higher extension level an earlier writer set', async () => {
    const pdf = await PDF.load(await textPdf(1));
    pdf.getCatalog().set(
      'Extensions',
      PdfDict.of({
        ADBE: PdfDict.of({ BaseVersion: PdfName.of('1.7'), ExtensionLevel: PdfNumber.of(11) }),
      }),
    );
    const written = await protectFile(await pdf.save(), OPEN_ONLY, null);
    if (!written.ok) throw new Error(written.why);
    expect(await extensionOf(written.bytes, 'open sesame')).toEqual({ base: '1.7', level: 11 });
  });

  it('changes a protected file given its permissions password', async () => {
    const stored = await protectedPdf({ userPassword: 'u', ownerPassword: 'o' });
    const written = await protectFile(stored, OPEN_ONLY, 'o');
    if (!written.ok) throw new Error(written.why);
    expect(await openWriter(written.bytes, 'u')).toBeNull();
    expect(await openWriter(written.bytes, 'open sesame')).not.toBeNull();
  });

  it('refuses to change a file that limits something, opened without owner access', async () => {
    const stored = await protectedPdf({
      userPassword: 'u',
      ownerPassword: 'o',
      permissions: { copy: false },
    });
    expect(await protectFile(stored, OPEN_ONLY, 'u')).toEqual({ ok: false, why: 'owner' });
  });

  it('changes a file that limits nothing by its open password', async () => {
    const stored = await protectedPdf({ userPassword: 'u', ownerPassword: 'o' });
    const written = await protectFile(stored, LIMITED, 'u');
    expect(written.ok).toBe(true);
  });

  it('writes the file plain where both passwords are off', async () => {
    const stored = await protectedPdf({ userPassword: 'u', ownerPassword: 'o' });
    const written = await protectFile(stored, { ...OPEN_ONLY, open: null }, 'o');
    if (!written.ok) throw new Error(written.why);
    const pdf = (await openWriter(written.bytes, null))!;
    expect(pdf.isEncrypted).toBe(false);
    expect(pdf.getPageCount()).toBe(2);
  });

  it('never touches the bytes handed in', async () => {
    const plain = await textPdf(1);
    const before = plain.slice();
    await protectFile(plain, OPEN_ONLY, null);
    expect(plain).toEqual(before);
  });

  it('answers unreadable for bytes the writer cannot read, or a password that does not open them', async () => {
    expect(await protectFile(new Uint8Array([1, 2, 3]), OPEN_ONLY, null)).toEqual({
      ok: false,
      why: 'unreadable',
    });
    const stored = await protectedPdf({ userPassword: 'u', ownerPassword: 'o' });
    expect(await protectFile(stored, OPEN_ONLY, 'nope')).toEqual({ ok: false, why: 'unreadable' });
  });
});

describe('readProtection', () => {
  it('reads a plain file as unprotected', async () => {
    expect(readProtection((await openWriter(await textPdf(1), null))!, false)).toEqual({
      protected: false,
    });
  });

  it('reads the ticks, choices and encryption a file was protected with', async () => {
    const written = await protectFile(await textPdf(1), LIMITED, null);
    if (!written.ok) throw new Error(written.why);
    expect(readProtection((await openWriter(written.bytes, null))!, false)).toEqual({
      protected: true,
      open: false,
      limits: true,
      choices: LIMITED.choices,
      encrypts: 'not-metadata',
      mayChange: false,
    });
    expect(readProtection((await openWriter(written.bytes, 'owner'))!, false)).toMatchObject({
      limits: true,
      choices: LIMITED.choices,
      mayChange: true,
    });
  });

  it('says a file that asked its open password, and that it limits nothing, may be changed by it', async () => {
    const written = await protectFile(await textPdf(1), OPEN_ONLY, null);
    if (!written.ok) throw new Error(written.why);
    expect(readProtection((await openWriter(written.bytes, 'open sesame'))!, true)).toEqual({
      protected: true,
      open: true,
      limits: false,
      choices: OPEN_ONLY.choices,
      encrypts: 'everything',
      mayChange: true,
    });
  });
});
