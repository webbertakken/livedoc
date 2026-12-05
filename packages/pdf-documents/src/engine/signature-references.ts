// What a signature says of the changes after it (docs/specs/035-pdf-documents/signing.md "Certificate signatures":
// Lock after signing; "Certified files": Certify): a field lock on its field, with the matching FieldMDP reference;
// a certification's DocMDP reference naming what it allows, with the catalogue's `Perms` naming the signature. Each
// as the standard has it (ISO 32000-2 12.8.2), written on the field before the signing's addition is saved.
import { PdfArray, PdfDict, PdfName, PdfNumber, type PDF } from '@libpdf/core';
import type { Certification } from '../file-signature';

/** The standard's number for what a certification allows. */
const PERMISSION: Readonly<Record<Certification, number>> = {
  'no-changes': 1,
  fields: 2,
  'fields-and-marks': 3,
};

export type SignatureReferences = {
  /** Lock after signing: every field locked by it. */
  readonly lock?: boolean;
  /** Certify: what it allows afterwards. */
  readonly certify?: Certification;
};

const params = (entries: Record<string, PdfName | PdfNumber>) =>
  PdfDict.of({ Type: PdfName.of('TransformParams'), ...entries, V: PdfName.of('1.2') });

const reference = (method: 'FieldMDP' | 'DocMDP', transform: PdfDict) =>
  PdfDict.of({
    Type: PdfName.of('SigRef'),
    TransformMethod: PdfName.of(method),
    TransformParams: transform,
  });

/** Writes what `asked` says onto the signature field `field`, whose value is the signature; nothing where it asks none. */
export function writeReferences(pdf: PDF, field: PdfDict, asked: SignatureReferences): void {
  if (asked.lock)
    field.set('Lock', PdfDict.of({ Type: PdfName.of('SigFieldLock'), Action: PdfName.of('All') }));
  if (!asked.lock && !asked.certify) return;
  const value = field.get('V');
  const signature = value?.type === 'ref' ? pdf.getObject(value) : null;
  if (value?.type !== 'ref' || signature?.type !== 'dict') return;
  const references: PdfDict[] = [];
  if (asked.certify)
    references.push(reference('DocMDP', params({ P: PdfNumber.of(PERMISSION[asked.certify]) })));
  if (asked.lock) references.push(reference('FieldMDP', params({ Action: PdfName.of('All') })));
  signature.set('Reference', PdfArray.of(...references));
  if (asked.certify) pdf.getCatalog().set('Perms', PdfDict.of({ DocMDP: value }));
}
