// The blanks New Document dims, each with its reason (docs/specs/013-workspace/new-document-menu.md "PDF document
// without file storage", D852): PDF document where it would be kept on LiveDoc on a host that stores no files.
import { useSyncExternalStore } from 'react';
import type { NewDocumentBlankId } from '@livedoc/templates';
import { useFilesEnabled } from '@/hooks/persistence/useFilesEnabled';
import {
  newDocumentCreator,
  subscribeNewDocumentCreator,
} from '@/lib/new-document/new-document-creator';
import { newDocumentLocationFor } from '@/lib/new-document/new-document-location';
import type { NewDocumentPlace } from '@/lib/new-document/pending-documents';
import { pdfDocumentRefusal } from '@/lib/new-document/pdf-document-refusal';

/** A dimmed blank's reason, by its id; a blank not named is offered. */
export type NewDocumentRefusals = Partial<Record<NewDocumentBlankId, string>>;

const noCreator = () => null;

export function useNewDocumentRefusals(place: NewDocumentPlace): NewDocumentRefusals {
  const filesEnabled = useFilesEnabled();
  const creator = useSyncExternalStore(subscribeNewDocumentCreator, newDocumentCreator, noCreator);
  // Nobody bound yet: where it is kept is not known, and /new decides it.
  const kept = creator ? newDocumentLocationFor(place, creator) : null;
  const pdf = pdfDocumentRefusal(filesEnabled, kept);
  return pdf ? { 'pdf-document': pdf } : {};
}
