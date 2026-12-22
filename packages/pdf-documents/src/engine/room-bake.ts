// What the room needs to check a Participant's signed file (docs/specs/035-pdf-documents/signing.md "The signed file
// is checked by the room"): its own bake of the live changes, as the browser makes it, and the judge of what follows
// it. The room bakes no protected file, nor a form whose fields calculate or format the values filled, since those
// need the reader the room has not; an Editor signs those. The entry the api loads only on the signing path.
import { PDF } from '@libpdf/core';
import type { BakeGuard, BakeRefusal } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { MARK_FACE_HASHES } from '../mark-face-hashes';
import { bakeLiveChanges, type LiveBakeInputs } from './bake-live-changes';
import { withoutClaims } from './conformance-claims';
import { textRewriteBy, type ReaderLoad } from './text-rewrite';
import type { MarkFaceSource } from './typesetter';

export { judgeSignatureTail, type TailFinding, type TailJudged } from './signature-tail';
export type { HarfBuzzLoad, MarkFaceSource } from './typesetter';
export type { ReaderLoad } from './text-rewrite';
export { MARK_FACE_HASHES } from '../mark-face-hashes';

/**
 * The mark faces as the room takes them: each by its key in `MARK_FACE_HASHES` from the document's blobs, `read`; a
 * face LiveDoc does not ship, or one not stored, throws, which refuses the bake by name.
 */
export const roomFaces =
  (read: (key: string) => Promise<Uint8Array<ArrayBuffer> | null>): MarkFaceSource =>
  async (file) => {
    const key = MARK_FACE_HASHES[file];
    const bytes = key ? await read(key) : null;
    if (!bytes) throw new Error(`the face ${file} is not among the document's blobs`);
    return bytes;
  };

/** Why the room did not bake: the file is protected, the form reckons, or the bake itself was refused. */
export type RoomBakeRefusal = 'protected' | 'calculated' | BakeRefusal;

export type RoomBake =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly refusal: RoomBakeRefusal; readonly guard?: BakeGuard };

/** The keys of a field's additional actions that change its value or how it is shown (ISO 32000-2, 12.6.3). */
const RECKONING_ACTIONS = ['K', 'F', 'V', 'C'] as const;

/** Whether the file is protected, or its form reckons the values filled; null where the room can bake it. */
async function cannotBake(
  stored: Uint8Array,
  fillsFields: boolean,
): Promise<'protected' | 'calculated' | 'unreadable' | null> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(stored.slice());
  } catch {
    return 'unreadable';
  }
  // Protected with a password or not, the room holds none: the browser's bake may differ from any it could make.
  if (pdf.isEncrypted) return 'protected';
  if (!fillsFields) return null;
  const form = pdf.getCatalog().getDict('AcroForm', pdf.context.resolve.bind(pdf.context));
  const order = form?.getArray('CO');
  if (order && order.length > 0) return 'calculated';
  const fields = pdf.getForm()?.getFields() ?? [];
  const reckons = fields.some((field) => {
    const actions = field.acroField().getDict('AA', pdf.context.resolve.bind(pdf.context));
    return actions !== undefined && RECKONING_ACTIONS.some((key) => actions.has(key));
  });
  return reckons ? 'calculated' : null;
}

/** The room's own bake of the live changes over the stored file; refused by name where the room cannot make it. */
export async function roomBake(
  inputs: Omit<LiveBakeInputs, 'reckon' | 'password' | 'write' | 'rewrite'> & {
    /** How the runtime starts the reader, for a bake holding an edited text box (editing-text.md "In the file"). */
    readonly reader?: ReaderLoad;
    /** Whether a file nobody changed claims nothing either, as one to be signed (saving.md "Conformance claims"). */
    readonly unclaimed?: boolean;
  },
): Promise<RoomBake> {
  if (!PdfLiveChanges.decodes(inputs.liveChanges)) return { ok: false, refusal: 'unreadable' };
  const fills = PdfLiveChanges.fieldValues(PdfLiveChanges.load([inputs.liveChanges])).length > 0;
  const cannot = await cannotBake(inputs.stored, fills);
  if (cannot) return { ok: false, refusal: cannot };
  const { reader, unclaimed, ...rest } = inputs;
  const baked = await bakeLiveChanges({
    ...rest,
    ...(reader ? { rewrite: textRewriteBy(reader) } : {}),
  });
  if (!baked.ok) return baked;
  if (!unclaimed || baked.kind !== 'unchanged') return { ok: true, bytes: baked.bytes };
  return {
    ok: true,
    bytes: (await withoutClaims(baked.bytes, null, rest.log ?? (() => {}))).bytes,
  };
}

/** How many pages a file holds; null where it does not open as a PDF (a repository file folded back). */
export async function pdfPageCount(bytes: Uint8Array): Promise<number | null> {
  try {
    return (await PDF.load(bytes.slice())).getPageCount();
  } catch {
    return null;
  }
}
