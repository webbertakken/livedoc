'use client';

// Hovering a redaction mark (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": Hovering):
// the redaction mark under the pointer on one page, so the page draws it as it will look applied; none once the
// pointer leaves it or the page.
import { useMemo, useState } from 'react';
import { MarkHit, type Mark, type PagePoint, type RedactionMark } from '@livedoc/pdf-documents';

export function usePdfRedactionHover(marks: readonly Mark[]) {
  const redactions = useMemo(
    () => marks.filter((mark): mark is RedactionMark => mark.kind === 'redaction'),
    [marks],
  );
  const [id, setId] = useState<string | null>(null);
  return {
    /** The redaction mark hovered, as the page holds it now; null where none is. */
    hovered: redactions.find((mark) => mark.id === id) ?? null,
    /** The pointer at `at` on the page; null where it left it. */
    move: (at: PagePoint | null) => {
      if (redactions.length === 0 && id === null) return;
      const hit = at ? MarkHit.at(redactions, at, 0) : null;
      const next = hit?.id ?? null;
      if (next !== id) setId(next);
    },
  };
}
