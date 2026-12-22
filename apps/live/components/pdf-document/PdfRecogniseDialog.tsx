'use client';

// Tools > Recognise text's dialog (docs/specs/035-pdf-documents/scans.md "Recognising"): the languages, the person's
// own first and ticked, at most PDF_OCR_MAX_LANGUAGES at a time; the pages as Print asks them, All being every scanned
// page; what the first run downloads; and Recognise.
import { useId, useState } from 'react';
import { PDF_OCR_MAX_LANGUAGES } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_SCANS_COPY } from '@/lib/pdf-document/pdf-recognition-copy';
import {
  RECOGNITION_LANGUAGES,
  languagesFor,
  type RecognitionLanguage,
} from '@/lib/pdf-document/pdf-recognition-languages';
import type { PdfRecognising } from '@/lib/pdf-document/usePdfRecognition';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export function PdfRecogniseDialog({
  recognising,
  count,
  current,
  labels,
}: {
  recognising: PdfRecognising;
  // The pages in the file, the one in view by its index, and each page's label.
  count: number;
  current: number;
  labels: readonly (string | null)[];
}) {
  if (!recognising.asking) return null;
  return (
    <RecogniseText recognising={recognising} count={count} current={current} labels={labels} />
  );
}

const nameOf = (code: RecognitionLanguage): string =>
  RECOGNITION_LANGUAGES.find((language) => language.code === code)?.name ?? code;

// Mounted only while open, so each opening starts from the person's own language and every scanned page.
function RecogniseText({
  recognising,
  count,
  current,
  labels,
}: {
  recognising: PdfRecognising;
  count: number;
  current: number;
  labels: readonly (string | null)[];
}) {
  const [offered] = useState(() => languagesFor(globalThis.navigator?.languages ?? []));
  const [chosen, setChosen] = useState<readonly RecognitionLanguage[]>(() => offered.slice(0, 1));
  const [problem, setProblem] = useState<string | null>(null);
  const pages = usePagesChoice(count, current, labels, 'all');
  const problemId = useId();
  const full = chosen.length >= PDF_OCR_MAX_LANGUAGES;
  const toggle = (code: RecognitionLanguage, on: boolean) => {
    setProblem(null);
    setChosen((was) => (on ? [...was, code] : was.filter((language) => language !== code)));
  };
  const recognise = () => {
    if (chosen.length === 0) return setProblem(PDF_SCANS_COPY.noLanguage);
    const asked = pages.chosen();
    if (asked !== undefined) recognising.recognise(chosen, asked);
  };
  return (
    <OfficeDialog
      helpArticle="pdfTools"
      open
      onClose={recognising.close}
      title={PDF_SCANS_COPY.title}
      primary={{ label: PDF_SCANS_COPY.primary, onPress: recognise }}
    >
      <div className="grid gap-4">
        <fieldset
          className="grid gap-1"
          aria-describedby={problem ? problemId : undefined}
          aria-invalid={problem ? true : undefined}
        >
          <legend className="mb-1 text-body">{PDF_SCANS_COPY.languages}</legend>
          {offered.map((code) => {
            const on = chosen.includes(code);
            return (
              <label key={code} className={PAGES_OPTION}>
                <input
                  type="checkbox"
                  className={PAGES_RADIO}
                  checked={on}
                  disabled={!on && full}
                  onChange={(event) => toggle(code, event.target.checked)}
                />
                {nameOf(code)}
              </label>
            );
          })}
          <p className="text-body text-(--office-muted)">
            {PDF_SCANS_COPY.languagesMost(PDF_OCR_MAX_LANGUAGES)}
          </p>
          {problem ? (
            <p id={problemId} role="alert" className="text-body text-(--office-error)">
              {problem}
            </p>
          ) : null}
        </fieldset>
        <PdfPagesChoice choice={pages} rangeLabel={PDF_SCANS_COPY.rangeLabel} />
        <p className="text-body text-(--office-muted)">{PDF_SCANS_COPY.download}</p>
      </div>
    </OfficeDialog>
  );
}
