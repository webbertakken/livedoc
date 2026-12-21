'use client';

// Detect fields' proposals in the Fields panel (docs/specs/035-pdf-documents/building-fields.md "Detecting fields"):
// each blank found with its tick, its name, its type and Dismiss, a name that cannot be made saying why; what was not
// read said above them; Add fields, its count a badge, makes those ticked, Cancel makes nothing. A press on a row's page goes there.
import { useEffect, useId, useRef } from 'react';
import { lucideX } from '@livedoc/icons/lucide';
import { CountBadge } from '@livedoc/ui';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import type { PdfFieldDetection } from '@/lib/pdf-document/usePdfFieldDetection';
import type { PdfFieldProposal } from '@/lib/pdf-document/pdf-field-detection';
import { PdfRowIconButton } from './PdfRowIconButton';

export const DETECT_LIST_COPY = {
  title: 'Detected fields',
  reading: 'Looking for blanks…',
  none: 'No blanks were found on these pages. Add fields with the tools above.',
  cut: 'More blanks were found than are listed here.',
  tick: (name: string) => `Make ${name}`,
  name: (page: number) => `Name, page ${page}`,
  type: (name: string) => `Type of ${name}`,
  dismiss: (name: string) => `Dismiss ${name}`,
  go: (page: number) => `Page ${page}`,
  types: { text: 'Text field', 'tick-box': 'Tick box', radio: 'Radio button' },
  option: (option: string) => `Stands for ${option}`,
  add: 'Add fields',
  adding: (count: number) => (count === 1 ? 'Add 1 field' : `Add ${count} fields`),
  cancel: 'Cancel',
} as const;

const BUTTON =
  'inline-flex h-row items-center rounded-control px-3 text-body text-(--office-ink) outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const PRIMARY =
  'relative inline-flex h-row items-center rounded-control bg-(--office-primary) px-3 text-body font-medium text-(--office-primary-ink) outline-none touch-target-y focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-offset-2 disabled:opacity-40';

function Proposal({
  proposal,
  problem,
  detection,
  onGo,
}: {
  proposal: PdfFieldProposal;
  problem: string | null;
  detection: PdfFieldDetection;
  onGo: (page: number) => void;
}) {
  const problemId = useId();
  const { key, name, page, type, ticked, option } = proposal;
  return (
    <li data-pdf-proposal={key} className="flex flex-col gap-1 rounded-control px-2 py-1.5">
      <div className="flex items-center gap-1">
        <input
          type="checkbox"
          checked={ticked}
          aria-label={DETECT_LIST_COPY.tick(name)}
          onChange={(event) => detection.change(key, { ticked: event.target.checked })}
          className="size-icon-row shrink-0 accent-(--office-focus)"
        />
        <input
          type="text"
          value={name}
          aria-label={DETECT_LIST_COPY.name(page + 1)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
          onChange={(event) => detection.change(key, { name: event.target.value })}
          className={`${OFFICE_PANEL_CONTROL} w-full min-w-0`}
        />
        <PdfRowIconButton
          label={DETECT_LIST_COPY.dismiss(name)}
          icon={lucideX}
          data="data-pdf-proposal-dismiss"
          disabled={false}
          onPress={() => detection.dismiss(key)}
        />
      </div>
      <div className="flex items-center gap-2 pl-6">
        <select
          value={type}
          aria-label={DETECT_LIST_COPY.type(name)}
          onChange={(event) =>
            detection.change(key, { type: event.target.value as PdfFieldProposal['type'] })
          }
          className={OFFICE_PANEL_CONTROL}
        >
          {(['text', 'tick-box', 'radio'] as const).map((each) => (
            <option key={each} value={each}>
              {DETECT_LIST_COPY.types[each]}
            </option>
          ))}
        </select>
        <button type="button" className={BUTTON} onClick={() => onGo(page)}>
          {DETECT_LIST_COPY.go(page + 1)}
        </button>
      </div>
      {type === 'radio' && option ? (
        <p className="pl-6 text-supporting text-(--office-muted)">
          {DETECT_LIST_COPY.option(option)}
        </p>
      ) : null}
      {problem ? (
        <p id={problemId} className="pl-6 text-supporting text-(--office-error)">
          {problem}
        </p>
      ) : null}
    </li>
  );
}

export function PdfFieldDetectionList({
  detection,
  onGo,
}: {
  detection: PdfFieldDetection;
  // Goes to a page by its index.
  onGo: (page: number) => void;
}) {
  // The panel turned to the proposals: the focus goes to its heading, as the item that opened it is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const { proposals, problems, notes, reading } = detection;
  return (
    <div className="flex flex-col">
      <h3
        ref={heading}
        tabIndex={-1}
        className="px-2 pt-2 text-supporting text-(--office-muted) outline-none"
      >
        {DETECT_LIST_COPY.title}
      </h3>
      {reading ? (
        <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
          {DETECT_LIST_COPY.reading}
        </p>
      ) : (
        <>
          {notes.map((note) => (
            <p key={note} className="px-2 pt-2 text-supporting text-(--office-muted)">
              {note}
            </p>
          ))}
          {proposals.length === 0 ? (
            <p className="px-2 py-2 text-body text-(--office-muted)">{DETECT_LIST_COPY.none}</p>
          ) : (
            <ul aria-label={DETECT_LIST_COPY.title} className="flex flex-col gap-0.5 py-1">
              {proposals.map((proposal) => (
                <Proposal
                  key={proposal.key}
                  proposal={proposal}
                  problem={problems.get(proposal.key) ?? null}
                  detection={detection}
                  onGo={onGo}
                />
              ))}
            </ul>
          )}
          {detection.cut ? (
            <p className="px-2 pb-2 text-supporting text-(--office-muted)">
              {DETECT_LIST_COPY.cut}
            </p>
          ) : null}
        </>
      )}
      <div className="flex items-center justify-end gap-2 px-2 py-2">
        <button type="button" className={BUTTON} onClick={() => detection.cancel()}>
          {DETECT_LIST_COPY.cancel}
        </button>
        <button
          type="button"
          className={PRIMARY}
          aria-label={DETECT_LIST_COPY.adding(detection.adding)}
          disabled={detection.adding === 0}
          onClick={() => detection.add()}
        >
          {DETECT_LIST_COPY.add}
          <CountBadge count={detection.adding} className="ml-2" />
        </button>
      </div>
    </div>
  );
}
