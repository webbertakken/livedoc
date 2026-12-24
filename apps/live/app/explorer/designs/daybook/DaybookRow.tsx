'use client';

// One document in the Daybook: its picture, its name, where it lives and what others did, and when.
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { touchedLabel } from '../kit/time-groups';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { SELECTED_ROW } from '../../document-row-shared';
import { SelectionCheckbox } from '../../entry-selection';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { useDesignData } from '../kit/DesignData';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { DocumentMarks } from '../kit/Marks';
import type { Place } from '../kit/places';
import type { TimeGroup } from '../kit/time-groups';

export function DaybookRow({
  entry,
  place,
  group,
  now,
  style,
  showPlace,
}: {
  entry: DocumentEntryProps;
  place: Place;
  group: TimeGroup;
  now: number;
  style: CSSProperties;
  /** A folder's own rows never repeat where they are. */
  showPlace: boolean;
}) {
  const { document: doc, ownerId, selected, selection } = entry;
  const { href, root, menu, menuButton } = useDesignEntry(entry);
  const others = useDesignData().activityOf(doc.id);
  return (
    <li
      {...root}
      style={style}
      className={`daybook-row group -mx-2 flex h-[60px] items-center gap-3 rounded-menu px-2 transition-colors hover:bg-white focus-within:bg-white dark:hover:bg-slate-800 dark:focus-within:bg-slate-800 ${selected ? SELECTED_ROW : ''}`}
    >
      <span className="relative shrink-0">
        <Link href={href} aria-hidden="true" tabIndex={-1}>
          <DocumentPicture
            document={doc}
            ownerId={ownerId}
            className="block h-11 w-[4.5rem] overflow-hidden rounded-control border border-slate-200 bg-white transition-colors group-hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:group-hover:border-slate-600"
          />
        </Link>
        <SelectionCheckbox name={doc.name} selection={selection} className="design-check" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="flex min-w-0 items-center gap-2">
          <DocumentName
            entry={entry}
            href={href}
            className="flex min-w-0 items-center text-body text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-slate-50"
          />
          <DocumentMarks document={doc} favourite={entry.favourite === true} words />
          <DocumentRowTags documentId={doc.id} compactOnPhone />
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-supporting text-slate-500 dark:text-slate-400">
          <span aria-hidden className="shrink-0 tabular-nums sm:hidden">
            {rowTime(doc.savedAt, group, now)}
          </span>
          {showPlace ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                place.open();
              }}
              className="min-w-0 truncate underline-offset-2 hover:text-slate-900 hover:underline dark:hover:text-slate-50"
            >
              {place.label}
            </button>
          ) : null}
          {others ? (
            <span
              className={`min-w-0 shrink-[2] truncate ${others.isNew ? 'text-brand-700 dark:text-brand-300' : ''}`}
            >
              {showPlace ? '· ' : ''}
              {others.sentence}
              {others.quote ? `: “${others.quote}”` : ''}
            </span>
          ) : null}
        </span>
      </div>
      <span className="w-7 shrink-0">{menuButton}</span>
      <time
        dateTime={new Date(doc.savedAt).toISOString()}
        className="w-16 shrink-0 text-right text-supporting max-sm:hidden tabular-nums text-slate-500 dark:text-slate-400"
      >
        {rowTime(doc.savedAt, group, now)}
      </time>
      {menu}
    </li>
  );
}

/** What the margin does not already say: a clock time under a day, a date under a week or a month. */
function rowTime(at: number, group: TimeGroup, now: number): string {
  if (group.kind === 'day')
    return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return touchedLabel(at, now);
}
