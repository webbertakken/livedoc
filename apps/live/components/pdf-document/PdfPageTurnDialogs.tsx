'use client';

// Turning pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"): on a
// signed file Editing's question first (signing.md "Changes after a signature"), and a polite status saying what
// turned.
import type { PdfPageTurns } from '@/lib/pdf-document/usePdfPageTurns';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';

export function PdfPageTurnDialogs({ turns }: { turns: PdfPageTurns }) {
  return (
    <>
      <PdfEditAnywayDialog
        sentence={turns.invalidating}
        onEditAnyway={turns.editAnyway}
        onCancel={turns.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-turned-said="">
        {turns.said}
      </p>
    </>
  );
}
