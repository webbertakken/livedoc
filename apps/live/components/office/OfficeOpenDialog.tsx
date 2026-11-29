'use client';

// File > Open's dialog (docs/specs/034-text-documents/files-and-print.md "Opening"): Open a file, on the LiveDoc tab
// (the person's documents, OfficeDocumentList), with Upload beside it: Browse opens the computer's chooser and a file
// dropped on the tab is taken the same way; a file of another type is refused in words and the dialog stays.
import { useId, useRef, useState, type DragEvent } from 'react';
import { debugLog } from '@/lib/debug-log';
import { fileAccepted } from '@/lib/office/office-open';
import { OfficeDialog } from './OfficeDialog';
import { OfficeDialogTabs, officeTabPanel } from './OfficeDialogTabs';
import { OfficeDocumentList } from './OfficeDocumentList';

type Tab = 'livedoc' | 'upload';
const TABS = [
  ['livedoc', 'LiveDoc'],
  ['upload', 'Upload'],
] as const;

export function OfficeOpenDialog({
  ownerId,
  currentId,
  accept,
  formats,
  onFile,
  onOpened,
  onClose,
}: {
  ownerId: string;
  // This document, left out of the list.
  currentId: string;
  // The chooser's types, which a dropped file must match too.
  accept: string;
  // The formats taken, in words ("Word, OpenDocument, ...").
  formats: string;
  // A file taken, chosen or dropped.
  onFile: (file: File) => void;
  // A document opened from the LiveDoc tab.
  onOpened: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const [tab, setTab] = useState<Tab>('livedoc');
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

  const take = (file: File) => {
    if (!fileAccepted(accept, file)) {
      debugLog('[office open] refused a dropped file', { type: file.type });
      setRefused(`${file.name} cannot be opened here.`);
      return;
    }
    setRefused(null);
    onFile(file);
  };
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setOver(true);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) take(file);
  };

  return (
    <OfficeDialog open onClose={onClose} title="Open a file" wide>
      <OfficeDialogTabs id={id} label="Open from" tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'livedoc' ? (
        <div {...officeTabPanel(id, 'livedoc')} className="flex min-h-0 flex-1 flex-col">
          <OfficeDocumentList
            ownerId={ownerId}
            leaveOut={currentId}
            what="office open"
            press={{ kind: 'link', onOpened }}
          />
        </div>
      ) : (
        <div
          {...officeTabPanel(id, 'upload')}
          onDragOver={onDragOver}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          data-over={over || undefined}
          className="flex min-h-64 flex-1 flex-col items-center justify-center gap-4 rounded-control border-2 border-dashed border-(--office-line) p-6 text-center data-over:border-(--office-primary) data-over:bg-(--office-hover)"
        >
          <p className="text-body text-(--office-ink)">Drag a file here</p>
          <p className="text-body text-(--office-muted)">or</p>
          <button
            type="button"
            onClick={() => picker.current?.click()}
            className="touch-target relative inline-flex h-prominent items-center rounded-full bg-(--office-primary) px-6 text-body font-medium text-(--office-primary-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-offset-2 focus-visible:ring-offset-(--office-dialog)"
          >
            Browse
          </button>
          <p className="text-supporting text-(--office-muted)">Opens {formats}.</p>
          {refused ? (
            <p role="alert" className="text-body text-(--office-error)">
              {refused}
            </p>
          ) : null}
          <input
            ref={picker}
            type="file"
            accept={accept}
            aria-label="Choose a file to open"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) take(file);
            }}
          />
        </div>
      )}
    </OfficeDialog>
  );
}
