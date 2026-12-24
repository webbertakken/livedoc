'use client';

// The readout (docs/specs/013-workspace/explorer-designs.md "Lightbox"): one line at the bottom edge that says what the
// pictures leave out, always in the same spot, so the wall itself stays pictures.
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { useExplorerDocumentsById } from '../../useDocumentEntryFor';
import { useDesignData } from '../kit/DesignData';
import { changedLine } from '../kit/facts';
import { DocumentMarks } from '../kit/Marks';
import { usePlaceOf } from '../kit/places';
import type { DesignList } from '../kit/useDesignList';
import { useReadOut } from './readout';
import { WallSlider } from './WallSlider';

export function Readout({
  list,
  step,
  setStep,
}: {
  list: DesignList;
  step: number;
  setStep: (step: number) => void;
}) {
  const { loading, favouriteIds } = useExplorer();
  const id = useReadOut();
  const byId = useExplorerDocumentsById();
  const now = useRelativeNow();
  const placeOf = usePlaceOf();
  const { activityOf } = useDesignData();
  const doc = id === null ? undefined : byId.get(id);
  const count = list.documents.length;
  return (
    <div
      data-toast-floor=""
      className="fixed inset-x-0 bottom-0 z-[var(--z-chrome)] flex h-prominent items-center gap-4 border-t border-slate-200 bg-slate-100 px-6 text-supporting text-slate-600 max-md:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
    >
      <span className="w-28 shrink-0 tabular-nums">
        {loading
          ? ''
          : `${count.toLocaleString('en-GB')} ${count === 1 ? 'document' : 'documents'}`}
      </span>
      {doc ? (
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="truncate text-body text-slate-900 dark:text-slate-50">{doc.name}</span>
          <DocumentMarks document={doc} favourite={favouriteIds.has(doc.id)} words />
          <span className="truncate">{placeOf(doc).label}</span>
          <span className="truncate">{changedLine(doc, activityOf(doc.id), now)}</span>
        </span>
      ) : (
        <span className="flex-1" />
      )}
      <span className="shrink-0 max-lg:hidden">Space peeks, + and - resize</span>
      <WallSlider step={step} setStep={setStep} />
    </div>
  );
}
