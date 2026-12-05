'use client';

// Choosing a visible certificate signature's place (docs/specs/035-pdf-documents/signing.md "Choosing the place"):
// while it is chosen the pages take a drag as the box (a dashed rectangle as it is drawn), a press as a box of its
// natural size or the empty signature field it lands in, and, as the Sign tool's, Enter at the centre of the page in
// view and each empty signature field's control. What is chosen goes to the dialog, which signs there.
import { useMemo } from 'react';
import type { PageField, PagePoint, PageReading, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { draggedPlace, pressedPlace } from './certificate-place';
import type { PdfPageShaping } from './usePdfPageShape';
import type { CertificateSigning } from './certificate-signing-dialog';
import type { PdfPageStamping } from './usePdfStampTool';

/** (default) The box's line as it is drawn: the shell's own blue, dashed. */
const DRAWN = { colour: '#2563eb', opacity: 1, width: 1, lineStyle: 'dashed' } as const;

export type PdfCertificatePlacing = {
  readonly shaping: PdfPageShaping;
  readonly stamping: PdfPageStamping;
};

export function usePdfCertificatePlace({
  signing,
  engine,
}: {
  signing: Pick<CertificateSigning, 'placing' | 'choosePlace'>;
  // What reads a page's fields; null before the PDF is open.
  engine: Pick<PdfEngine, 'fields'> | null;
}): PdfCertificatePlacing | null {
  const { placing, choosePlace } = signing;
  return useMemo(() => {
    if (!placing || !engine) return null;
    // A page's fields as read; none where they cannot be, so the press places a box.
    const fieldsOf = async (index: number): Promise<readonly PageField[]> => {
      try {
        return await engine.fields(index);
      } catch (error) {
        debugLog(
          `[pdf] form-fields-failed reason=${error instanceof Error ? error.name : 'unknown'}`,
        );
        return [];
      }
    };
    const pressed = async (index: number, at: PagePoint, page: PageReading, keyed: boolean) => {
      const place = pressedPlace(index, at, page, await fieldsOf(index));
      choosePlace(place, place.kind === 'field' ? 'field' : keyed ? 'key' : 'press');
      return null;
    };
    return {
      // Enter at the centre of the page in view, and a signature field's control: the Sign tool's placing.
      stamping: { onStamp: (index, at, reading) => pressed(index, at, reading, true) },
      shaping: {
        kind: 'rectangle',
        ...DRAWN,
        onShape: (index, shape, from, page) => {
          if (!page) return;
          if (!shape || !('rect' in shape)) return void pressed(index, from, page, false);
          void fieldsOf(index).then((fields) => {
            const place = draggedPlace(index, shape.rect, from, page, fields);
            choosePlace(place, place.kind === 'field' ? 'field' : 'drag');
          });
        },
      },
    };
  }, [placing, engine, choosePlace]);
}
