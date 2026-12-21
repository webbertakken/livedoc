'use client';

// The notice bar while text recognition runs (docs/specs/035-pdf-documents/scans.md "Recognising", "Keyboard and
// accessibility"): the page it reads and Cancel, which keeps what is done; told to a screen reader at most every five
// pages, politely.
import { PDF_SCANS_COPY, recognitionProgress } from '@/lib/pdf-document/pdf-recognition-copy';
import type { PdfRecognising } from '@/lib/pdf-document/usePdfRecognition';
import { PdfNoticeBar } from './PdfNoticeBar';

// Pages between two things told to a screen reader.
const SPOKEN_EVERY = 5;

export function PdfRecognitionProgress({ recognising }: { recognising: PdfRecognising }) {
  const { progress } = recognising;
  if (!progress) return null;
  const spokenAt = Math.floor(progress.done / SPOKEN_EVERY) * SPOKEN_EVERY;
  return (
    <PdfNoticeBar
      sentence={recognitionProgress(progress.done, progress.total)}
      spoken={recognitionProgress(spokenAt, progress.total)}
      action={PDF_SCANS_COPY.cancel}
      onAction={recognising.cancel}
    />
  );
}
