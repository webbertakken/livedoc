// The fields a signature locked (docs/specs/035-pdf-documents/signing.md "Certified files": a field a signature
// locked reads as read-only). A signed signature field's `Lock` names every field, the fields it lists, or every field
// but those; an unsigned field's lock takes hold only once it is signed. Read through the writer.
import { PdfString, type PDF, type PdfDict, type PdfRef } from '@libpdf/core';

/** What one signature's lock names. */
export type SignatureLock =
  | { readonly kind: 'all' }
  | { readonly kind: 'include' | 'exclude'; readonly fields: ReadonlySet<string> };

/** The locks of the file's signed signature fields, in the form's order; a lock that names no action is none. */
export function signatureLocks(pdf: PDF | null): SignatureLock[] {
  const locks: SignatureLock[] = [];
  for (const field of pdf?.getForm()?.getSignatureFields() ?? []) {
    if (!field.isSigned()) continue;
    const resolve = (ref: PdfRef) => pdf?.getObject(ref) ?? null;
    const dict = field.acroField().getDict('Lock', resolve);
    if (!dict) continue;
    const action = dict.getName('Action')?.value;
    if (action === 'All') locks.push({ kind: 'all' });
    else if (action === 'Include' || action === 'Exclude')
      locks.push({ kind: action === 'Include' ? 'include' : 'exclude', fields: namesOf(dict) });
  }
  return locks;
}

function namesOf(lock: PdfDict): ReadonlySet<string> {
  const fields = lock.getArray('Fields');
  if (!fields) return new Set();
  return new Set(
    fields.toArray().flatMap((item) => (item instanceof PdfString ? [item.asString()] : [])),
  );
}

/** Whether any of `locks` locks the field of full name `name`. */
export const lockedBy = (locks: readonly SignatureLock[], name: string): boolean =>
  locks.some((lock) =>
    lock.kind === 'all'
      ? true
      : lock.kind === 'include'
        ? lock.fields.has(name)
        : !lock.fields.has(name),
  );

/** The fields as read, each one `locks` lock read-only; a signature field keeps what it reads as. */
export const withLocks = <
  F extends { readonly name: string; readonly type: string; readonly readOnly: boolean },
>(
  fields: readonly F[],
  locks: readonly SignatureLock[],
): readonly F[] =>
  locks.length === 0
    ? fields
    : fields.map((field) =>
        field.type !== 'signature' && !field.readOnly && lockedBy(locks, field.name)
          ? { ...field, readOnly: true }
          : field,
      );
