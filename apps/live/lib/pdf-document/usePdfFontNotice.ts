'use client';

// The notice of a text box set partly in a face of LiveDoc's (docs/specs/035-pdf-documents/editing-text.md "Missing
// glyphs": a glyph a file's font lacks, a licence that forbids editing with it, or a Type 3 font): shown once as a
// message the first time the box holding the caret needs a face in place of a file's font, and the box's description
// while it holds the caret.
import { useEffect, useRef } from 'react';
import type { FontSubstitute } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';

export const PDF_FONT_NOTICE_NONE =
  "Some characters can't be typed here: no font LiveDoc has draws them.";

/**
 * What the notice says of one face set in place of a file's font, for a glyph it lacks or the reason it is never
 * written with, or of characters no face holds.
 */
export const pdfFontNotice = ({ font, family, lock }: FontSubstitute): string => {
  if (!family) return PDF_FONT_NOTICE_NONE;
  if (lock === 'licence')
    return `This text uses ${family}, because the licence of ${font} in this file does not allow editing.`;
  if (lock === 'drawings')
    return `This text uses ${family}, because ${font} in this file draws pictures, not letters you can type.`;
  return `Some characters use ${family}, because ${font} in this file has no glyph for them.`;
};

/** The notices of a box's substitutes, each said once, in order. */
export const pdfFontNotices = (substitutes: readonly FontSubstitute[] | undefined): string[] => [
  ...new Set((substitutes ?? []).map(pdfFontNotice)),
];

/**
 * The description of the box `key` (the caret's) from its substitutes; each notice not yet shown for the box is shown
 * as a message, once.
 */
export function usePdfFontNotice(
  key: string | null,
  substitutes: readonly FontSubstitute[] | undefined,
): string | undefined {
  const toast = useToast();
  const shown = useRef(new Set<string>());
  const notices = pdfFontNotices(substitutes);
  // One line a notice: what the effect shows, unchanged by a layout that needs the same faces.
  const lines = notices.join('\n');
  useEffect(() => {
    if (!key || !lines) return;
    for (const notice of lines.split('\n')) {
      const name = `${key}|${notice}`;
      if (shown.current.has(name)) continue;
      shown.current.add(name);
      toast.info(notice);
      track('Pdf', 'Changed', 'FontSubstituted');
      debugLog(`[pdf] font-notice page=${Number(key.split(':')[0]) + 1}`);
    }
  }, [key, lines, toast]);
  return notices.length > 0 ? notices.join(' ') : undefined;
}
