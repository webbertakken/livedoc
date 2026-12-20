// A file's `Redact` read as a redaction mark's look (docs/specs/035-pdf-documents/redaction-and-protection.md "A
// redaction mark": a file's `Redact` reads back): its overlay words with their repeat, alignment and LiveDoc's family;
// a size or colour its `DA` does not say takes the default. Its quadrilaterals, text and fill are read as any mark's.
import { PDF_OVERLAY_TEXT_MAX_CHARS, PDF_REDACTION_OVERLAY_SIZE_PT } from '../limits';
import { REDACTION_OVERLAY_COLOUR, type RedactionOverlay } from '../redaction-look';
import { OVERLAY_FONT_KEY } from './redaction-annotation';
import type { ReaderFile } from './reader-file';

/** `Q` as the reader numbers it. */
const ALIGNS = { 0: 'left', 2: 'right' } as const;

/** The overlay of a file's `Redact`, its size and colour as its `DA` says them where it does; none for no words. */
export function overlayRead(
  file: ReaderFile,
  annotation: number,
  said: { readonly size: number | null; readonly colour: string | null },
): { overlay?: RedactionOverlay } {
  const { p } = file;
  const words = file.written(PDF_OVERLAY_TEXT_MAX_CHARS, (buffer, size) =>
    p.EPDFAnnot_GetOverlayText(annotation, buffer, size),
  );
  if (!/\S/.test(words)) return {};
  const font = file.written(64, (buffer, size) =>
    p.FPDFAnnot_GetStringValue(annotation, OVERLAY_FONT_KEY, buffer, size),
  );
  const align = p.FPDFAnnot_HasKey(annotation, 'Q')
    ? ALIGNS[p.EPDFAnnot_GetTextAlignment(annotation) as keyof typeof ALIGNS]
    : undefined;
  return {
    overlay: {
      words,
      ...(font ? { font } : {}),
      size: said.size ?? PDF_REDACTION_OVERLAY_SIZE_PT,
      colour: said.colour ?? REDACTION_OVERLAY_COLOUR,
      ...(p.EPDFAnnot_GetOverlayTextRepeat(annotation) ? { repeat: true as const } : {}),
      ...(align ? { align } : {}),
    },
  };
}
