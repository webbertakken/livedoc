'use client';

// What a design says about a document beside its name, only where it differs from the usual
// (docs/specs/013-workspace/explorer-designs.md "Marks"): a private document of the person's own says nothing.
import { HoverCard } from '@livedoc/ui';
import {
  ShareIcon,
  SparkleIcon,
  StarIcon,
  TeamIcon,
  ThisBrowserIcon,
} from '@/components/primitives/explorer-icons';
import {
  GENERATED_DESCRIPTION,
  GENERATED_LABEL,
  isGenerated,
} from '@/components/primitives/GeneratedPill';
import { DriveNoticeMarker } from '@/components/drive/DriveNoticeMarker';
import { DocumentSyncMark } from '@/components/drive/DocumentSyncMark';
import { useThisBrowserDescription } from '@/hooks/ui/useDeletingBrowser';
import { isInThisBrowser } from '@/lib/document-space';
import { THIS_BROWSER_LABEL } from '@/lib/this-browser-words';
import { isMirrorable } from '../../document-badges';
import type { PaneDocument } from '../../views';

/** The Generated mark: a sparkle, and the word where there is room for words. */
export function GeneratedMark({ words = false }: { words?: boolean }) {
  return (
    <HoverCard title={GENERATED_LABEL} description={GENERATED_DESCRIPTION}>
      <span
        data-generated=""
        className="design-generated inline-flex shrink-0 items-center gap-1 text-supporting"
      >
        <SparkleIcon size={12} />
        <span className={words ? 'text-optical-line max-sm:sr-only' : 'sr-only'}>
          {GENERATED_LABEL}
        </span>
      </span>
    </HoverCard>
  );
}

type Access = { icon: typeof ShareIcon; label: string; description: string };

function accessOf(doc: PaneDocument, thisBrowser: string): Access | null {
  if (isInThisBrowser(doc))
    return {
      icon: ThisBrowserIcon,
      label: THIS_BROWSER_LABEL,
      description: thisBrowser,
    };
  if (doc.shared || doc.shareCode)
    return { icon: ShareIcon, label: 'Shared', description: 'Anyone with the link can open it.' };
  if (doc.team)
    return {
      icon: TeamIcon,
      label: 'Team',
      description: `Everyone in ${doc.team.name} can open it.`,
    };
  return null;
}

/** Who else can open it, or that it lives only here: an icon named by its card. */
export function AccessMark({ document: doc }: { document: PaneDocument }) {
  const access = accessOf(doc, useThisBrowserDescription());
  if (!access) return null;
  const Icon = access.icon;
  return (
    <HoverCard title={access.label} description={access.description}>
      <span className="inline-flex shrink-0 items-center text-slate-500 dark:text-slate-400 [&_svg]:size-icon-row">
        <Icon />
        <span className="sr-only">{access.label}</span>
      </span>
    </HoverCard>
  );
}

export function StarMark() {
  return (
    <span className="inline-flex shrink-0 items-center">
      <span aria-hidden className="text-amber-600 dark:text-amber-400 [&_svg]:size-icon-row">
        <StarIcon filled />
      </span>
      <span className="sr-only">Favourite</span>
    </span>
  );
}

/** Every mark of a row, in one order everywhere: star, Generated, access, Drive. */
export function DocumentMarks({
  document: doc,
  favourite,
  words = false,
}: {
  document: PaneDocument;
  favourite: boolean;
  words?: boolean;
}) {
  return (
    <>
      {favourite ? <StarMark /> : null}
      {isGenerated(doc) ? <GeneratedMark words={words} /> : null}
      <AccessMark document={doc} />
      <DriveNoticeMarker documentId={doc.id} />
      <DocumentSyncMark documentId={doc.id} savedAt={doc.savedAt} mirrorable={isMirrorable(doc)} />
    </>
  );
}
