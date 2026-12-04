'use client';

// The title row's signature chip (docs/specs/035-pdf-documents/reading-surface.md "The title row"): drawn when the file
// carries certificate signatures, saying "Signed", "Signed, changed since" or "Signature problem"; a press opens the
// Signatures panel (signing.md "The signatures panel").
import { lucideCircleCheck, lucideTriangleAlert } from '@livedoc/icons/lucide';
import { Glyph, Prims } from '@livedoc/ui';
import { PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';

export function PdfSignatureChip({ words, onOpen }: { words: string; onOpen: () => void }) {
  const problem = words === PDF_SIGNATURES_COPY.problem;
  return (
    <button
      type="button"
      data-pdf-signature-chip={problem ? 'problem' : 'signed'}
      aria-label={`${words}: open Signatures`}
      onClick={onOpen}
      className="touch-target relative inline-flex h-chip items-center gap-1 rounded-full border border-(--office-line) px-2 text-supporting text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    >
      <span aria-hidden="true" className="flex text-(--office-icon)">
        <Glyph size={14} units={24}>
          <Prims prims={problem ? lucideTriangleAlert : lucideCircleCheck} />
        </Glyph>
      </span>
      <span className="whitespace-nowrap max-sm:sr-only">{words}</span>
    </button>
  );
}
