'use client';

import type { PdfDocumentFacts } from '@livedoc/api-schema';
import { lucideGlyph } from '@livedoc/ui';
import { lucideLock, lucideSignature } from '@livedoc/icons/lucide';

// A PDF document's facts beside its name in the Details view (docs/specs/035-pdf-documents/starting-and-finding.md
// "Finding it"): "Signed" where its stored file holds a signature, "Protected" where it needs a password. An icon and
// words, never colour alone, in the quiet slate of a fact rather than a warning.

const PILL =
  'optical-edges inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-supporting bg-slate-100 text-slate-700 ring-1 ring-slate-400 dark:bg-slate-700/40 dark:text-slate-200 dark:ring-slate-500';

const SignedIcon = lucideGlyph(lucideSignature, 10);
const ProtectedIcon = lucideGlyph(lucideLock, 10);

export function PdfFactPills({ facts }: { facts: PdfDocumentFacts | undefined }) {
  if (!facts) return null;
  return (
    <>
      {facts.signed ? (
        <span className={PILL} data-pdf-fact="signed">
          <SignedIcon />
          <span className="text-optical-line">Signed</span>
        </span>
      ) : null}
      {facts.protected ? (
        <span className={PILL} data-pdf-fact="protected">
          <ProtectedIcon />
          <span className="text-optical-line">Protected</span>
        </span>
      ) : null}
    </>
  );
}
