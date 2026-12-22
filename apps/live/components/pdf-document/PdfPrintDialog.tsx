'use client';

// LiveDoc's own small dialog before the browser's (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"):
// only what the browser cannot know. Pages: all, the current one, or a range; Marks: the document with LiveDoc's marks,
// or as it arrived, or with the comments summary after them where the PDF holds a thread; Fields: with their values or
// blank, where the PDF has fields. Enter prints, Escape
// closes; a range that is none says so under its field and prints nothing.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { PdfPrintChoice } from '@/lib/pdf-document/pdf-print';
import {
  PAGES_OPTION as OPTION,
  PAGES_RADIO as RADIO,
  PdfPagesChoice,
  usePagesChoice,
} from './PdfPagesChoice';

type Marks = 'yes' | 'no' | 'summary';

export function PdfPrintDialog({
  open,
  count,
  current,
  labels = [],
  onClose,
  onPrint,
  summaryOffered = false,
  summaryChosen = false,
  blankOffered = false,
}: {
  open: boolean;
  // The pages in the file, and the one in view, by its index.
  count: number;
  current: number;
  // Each page's label, null where it has none: Pages takes a label too.
  labels?: readonly (string | null)[];
  onClose: () => void;
  onPrint: (choice: PdfPrintChoice) => void;
  /** The PDF holds a thread: Document, marks and a comments summary is offered. */
  summaryOffered?: boolean;
  /** Opened by Print with comments: the summary is chosen. */
  summaryChosen?: boolean;
  /** The PDF has fields and prints as a PDF: Fields, with their values or Blank, is offered. */
  blankOffered?: boolean;
}) {
  const name = useId();
  const pagesChoice = usePagesChoice(count, current, labels);
  const [chosenMarks, setMarks] = useState<Marks>(summaryChosen ? 'summary' : 'yes');
  const [chosenBlank, setBlank] = useState(false);
  const blank = blankOffered && chosenBlank;
  // Print with comments chooses the summary each time it opens the dialog.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && summaryChosen) setMarks('summary');
  }
  const marks: Marks = chosenMarks === 'summary' && !summaryOffered ? 'yes' : chosenMarks;
  const choice = (chosen: readonly number[] | null): PdfPrintChoice => ({
    pages: chosen,
    marks: marks !== 'no',
    ...(marks === 'summary' ? { summary: true as const } : {}),
    ...(blank ? { blank: true as const } : {}),
  });

  const print = () => {
    const chosen = pagesChoice.chosen();
    if (chosen !== undefined) onPrint(choice(chosen));
  };

  return (
    <OfficeDialog
      helpArticle="pdfFiles"
      open={open}
      onClose={onClose}
      title="Print"
      primary={{ label: 'Print', onPress: print }}
    >
      <PdfPagesChoice choice={pagesChoice} rangeLabel="Pages to print" />
      <fieldset className="mt-4 grid gap-1">
        <legend className="mb-1 text-body">Marks</legend>
        <label className={OPTION}>
          <input
            type="radio"
            name={`${name}-marks`}
            className={RADIO}
            checked={marks === 'yes'}
            onChange={() => setMarks('yes')}
          />
          Document and marks
        </label>
        <label className={OPTION}>
          <input
            type="radio"
            name={`${name}-marks`}
            className={RADIO}
            checked={marks === 'no'}
            onChange={() => setMarks('no')}
          />
          Document only
        </label>
        {summaryOffered ? (
          <label className={OPTION}>
            <input
              type="radio"
              name={`${name}-marks`}
              className={RADIO}
              checked={marks === 'summary'}
              onChange={() => setMarks('summary')}
            />
            Document, marks and a comments summary
          </label>
        ) : null}
      </fieldset>
      {blankOffered ? (
        <fieldset className="mt-4 grid gap-1">
          <legend className="mb-1 text-body">Fields</legend>
          <label className={OPTION}>
            <input
              type="radio"
              name={`${name}-fields`}
              className={RADIO}
              checked={!blank}
              onChange={() => setBlank(false)}
            />
            With their values
          </label>
          <label className={OPTION}>
            <input
              type="radio"
              name={`${name}-fields`}
              className={RADIO}
              checked={blank}
              onChange={() => setBlank(true)}
            />
            Blank
          </label>
        </fieldset>
      ) : null}
    </OfficeDialog>
  );
}
