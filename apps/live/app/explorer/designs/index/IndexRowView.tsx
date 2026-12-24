'use client';

// One line of the Index: picture, name, place, whose hand, when.
import Link from 'next/link';
import { memo } from 'react';
import { HoverCard } from '@livedoc/ui';
import { SparkleIcon } from '@/components/primitives/explorer-icons';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import { SELECTED_ROW } from '../../document-row-shared';
import { SelectionCheckbox } from '../../entry-selection';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { useDesignData } from '../kit/DesignData';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { AccessMark, StarMark } from '../kit/Marks';
import { touchedLabel } from '../kit/time-groups';
import { INDEX_GRID } from './IndexTable';
import type { IndexRow } from './useIndexRows';

export const IndexRowView = memo(function IndexRowView({
  row,
  entry,
  active,
  several,
  now,
  onActive,
  showPlace,
}: {
  row: IndexRow;
  entry: DocumentEntryProps;
  active: boolean;
  /** Something is selected: every check box shows, on a phone too. */
  several: boolean;
  now: number;
  onActive: (id: string) => void;
  showPlace: boolean;
}) {
  const { document: doc, ownerId, selected, selection } = entry;
  const { href, root, menu, menuButton } = useDesignEntry(entry);
  const others = useDesignData().activityOf(doc.id);
  const who = others?.people[0]?.name?.split(' ')[0];
  return (
    <li
      {...root}
      data-active={active}
      onPointerMove={active ? undefined : () => onActive(doc.id)}
      onFocus={() => onActive(doc.id)}
      className={`${INDEX_GRID} group h-10 rounded-control px-2 ${active ? 'bg-brand-50 dark:bg-brand-500/15' : ''} ${selected ? SELECTED_ROW : ''}`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="relative shrink-0">
          <Link href={href} aria-hidden="true" tabIndex={-1}>
            <DocumentPicture
              document={doc}
              ownerId={ownerId}
              className="block h-chip w-9 overflow-hidden rounded-control border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950"
            />
          </Link>
          <SelectionCheckbox
            name={doc.name}
            selection={selection}
            className={`design-check ${several ? '' : 'max-sm:hidden'}`}
          />
        </span>
        <DocumentName
          entry={entry}
          href={href}
          className="flex min-w-0 text-body text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-slate-50"
        />
        {entry.favourite ? <StarMark /> : null}
        <AccessMark document={doc} />
        {isGenerated(doc) ? (
          <span className="design-generated shrink-0 md:hidden">
            <SparkleIcon size={12} />
            <span className="sr-only">Generated</span>
          </span>
        ) : null}
        <span className="ml-auto shrink-0">{menuButton}</span>
      </span>
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          row.where.open();
        }}
        className={`min-w-0 truncate text-left text-body text-slate-600 underline-offset-2 hover:underline max-md:hidden dark:text-slate-300 ${showPlace ? '' : 'invisible'}`}
      >
        {row.place}
      </button>
      <span className="flex min-w-0 items-center gap-2 text-body text-slate-600 max-md:hidden dark:text-slate-300">
        {isGenerated(doc) ? <SparkleIcon size={12} /> : null}
        <span className="truncate">{row.maker}</span>
      </span>
      <HoverCard
        title="Changed"
        description={others?.sentence ?? ''}
        disabled={!others}
        className="min-w-0 justify-self-end"
      >
        <span
          className={`block truncate text-right text-supporting tabular-nums ${others?.isNew ? 'font-medium text-slate-900 dark:text-slate-50' : 'text-slate-600 dark:text-slate-300'}`}
        >
          {who ? `${who} ` : ''}
          {touchedLabel(doc.savedAt, now)}
        </span>
      </HoverCard>
      {menu}
    </li>
  );
});
