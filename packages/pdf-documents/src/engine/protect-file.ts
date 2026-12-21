// Setting, changing and removing a PDF's protection (docs/specs/035-pdf-documents/redaction-and-protection.md
// "Writing it", "Changing and removing it"): the file rewritten whole with AES-256 revision 6, or plain; and the
// protection a file has, read back for the dialog. The passwords stay in the worker: nothing here logs or keeps one.
import { PdfDict, PdfName, PdfNumber, PdfRef, type PDF, type Permissions } from '@libpdf/core';
import { PdfPermissions } from '../permissions';
import {
  Protection,
  type PdfProtectionRead,
  type ProtectionSettings,
  type ProtectWritten,
} from '../protection';
import { openWriter } from './writer';

// AES-256 asks PDF 1.7 with Adobe's extension level 8, or 2.0 (redaction-and-protection.md "Writing it").
const AES_256_BASE = '1.7';
const AES_256_EXTENSION_LEVEL = 8;
const PDF_2 = 2;

/** What the writer's flags ask, as the reader names it. */
const askedOf = (bits: Permissions): PdfPermissions => ({
  print: bits.print,
  printSharp: bits.print && bits.printHighQuality,
  changeContent: bits.modify,
  copy: bits.copy,
  mark: bits.annotate,
  fill: bits.annotate || bits.fillForms,
  organise: bits.assemble,
});

/** What the file's permissions ask, whatever password opened it: owner access answers yes to everything. */
const fileAsks = (pdf: PDF): PdfPermissions => {
  const handler = pdf.context.info.securityHandler;
  return handler ? askedOf(handler.permissions) : PdfPermissions.all();
};

/** Whether the password the file was opened with may change it: owner access, or a file that limits nothing. */
const mayChange = (pdf: PDF): boolean =>
  pdf.hasOwnerAccess() || PdfPermissions.asksNothing(fileAsks(pdf));

/** The protection `pdf` has; `asked`: whether opening it asked a password, which the writer cannot tell. */
export function readProtection(pdf: PDF, asked: boolean): PdfProtectionRead {
  if (!pdf.isEncrypted) return { protected: false };
  const asks = fileAsks(pdf);
  return {
    protected: true,
    open: asked,
    limits: !PdfPermissions.asksNothing(asks),
    choices: Protection.choicesOf(asks),
    encrypts: pdf.getSecurity().encryptMetadata === false ? 'not-metadata' : 'everything',
    mayChange: mayChange(pdf),
  };
}

const versionOf = (pdf: PDF): number => Number.parseFloat(pdf.version) || 0;

/** Adobe's extension level 8 in the catalog, where the file has no higher one; other extensions kept. */
function markExtension(pdf: PDF): void {
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const catalog = pdf.getCatalog();
  const extensions = catalog.getDict('Extensions', resolve) ?? new PdfDict();
  const adbe = extensions.getDict('ADBE', resolve);
  const level = adbe?.getNumber('ExtensionLevel')?.value ?? 0;
  if (adbe?.getName('BaseVersion')?.value === AES_256_BASE && level >= AES_256_EXTENSION_LEVEL)
    return;
  extensions.set(
    'ADBE',
    PdfDict.of({
      BaseVersion: PdfName.of(AES_256_BASE),
      ExtensionLevel: PdfNumber.of(AES_256_EXTENSION_LEVEL),
    }),
  );
  catalog.set('Extensions', extensions);
}

/**
 * `bytes` (a bake of the open file) rewritten whole as `settings` ask: protected with AES-256, or plain where both
 * passwords are off. `password`: the one the file was opened with, which must be allowed to change a protected file.
 */
export async function protectFile(
  bytes: Uint8Array,
  settings: ProtectionSettings,
  password: string | null,
): Promise<ProtectWritten> {
  const opened = await openWriter(bytes, password);
  if (!opened) return { ok: false, why: 'unreadable' };
  let pdf = opened;
  if (opened.isEncrypted) {
    if (!mayChange(opened)) return { ok: false, why: 'owner' };
    // The writer changes a protection only with owner access: the file is made plain first, then protected anew.
    opened.removeProtection({ ignorePermissions: true });
    const plain = await openWriter(await opened.save(), null);
    if (!plain) return { ok: false, why: 'unreadable' };
    pdf = plain;
  }
  const { open, permissions, choices, encrypts } = settings;
  if (open !== null || permissions !== null) {
    pdf.setProtection({
      userPassword: open ?? '',
      // Without a permissions password the open password guards the permissions, as the standard has it.
      ownerPassword: permissions ?? open ?? '',
      permissions: Protection.bitsOf(
        permissions === null ? { printing: 'allowed', changes: 'any', copying: true } : choices,
      ),
      algorithm: 'AES-256',
      encryptMetadata: encrypts === 'everything',
    });
    if (versionOf(pdf) < PDF_2) {
      pdf.upgradeVersion(AES_256_BASE);
      markExtension(pdf);
    }
  }
  return { ok: true, bytes: (await pdf.save()) as Uint8Array<ArrayBuffer> };
}
