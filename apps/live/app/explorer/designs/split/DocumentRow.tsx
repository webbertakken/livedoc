'use client';

// A document in Split's list (docs/specs/013-workspace/explorer-designs.md "Split"): one line in its own folder, two in
// a list of many places. A press shows it in the preview; a double press, Enter, or a touch opens it.
import type { MouseEvent } from 'react';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { SELECTED_ROW } from '../../document-row-shared';
import { SelectionCheckbox } from '../../entry-selection';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { assignAppLocation } from '@/lib/app-location';
import { useMediaQuery } from '@livedoc/ui';
import { useDesignData } from '../kit/DesignData';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { DocumentMarks } from '../kit/Marks';
import { rowTime, type TimeGroup } from '../kit/time-groups';
import type { Place } from '../kit/places';
import { rem } from '../kit/text-size';
import { hasPreview, setActiveDocument, useIsActiveDocument } from './active';
import { rowSelection } from './row-selection';

const FOLDER_ROW_PX = 40;
/** A thumb's height (touch-targets.md), where that is what presses the row. */
const TOUCH_ROW_PX = 44;

/** How tall a row of a folder stands, for the finger or the pointer in use. */
export function useFolderRowPx(): number {
  return useMediaQuery('(pointer: coarse)') ? TOUCH_ROW_PX : FOLDER_ROW_PX;
}

/** How tall a row of a list of many places stands: its place is its second line. */
export const PLACED_ROW_PX = 52;

/** The ring of a row whose name has the keyboard's focus. */
export const ROW_FOCUS =
  'has-[a:focus-visible]:outline-2 has-[[data-row-focus]:focus-visible]:outline-2 -outline-offset-2 outline-brand-500';
/** A row's time, which gives way to its menu under the pointer, and never takes a press from it. */
export const QUIET_ON_HOVER =
  'pointer-events-none shrink-0 text-supporting tabular-nums transition-opacity group-focus-within:opacity-0 group-hover:opacity-0 pointer-coarse:opacity-100!';
/** What a row says beside its name; the row shown stands on a tint, where the dark palette's quieter text is under AA. */
export const QUIET_TEXT = 'text-slate-600 dark:text-slate-400';
const QUIET_TEXT_SHOWN = 'text-slate-600 dark:text-slate-300';

/** A touch opens a document, and so does any press where there is no preview to show it in. */
const opensAtOnce = () => window.matchMedia('(pointer: coarse)').matches || !hasPreview();

export function DocumentRow({
  entry,
  place,
  now,
  height,
  group = null,
  picked,
}: {
  entry: DocumentEntryProps;
  /** Where it lives, in a list of many places; none in its own folder. */
  place?: Place;
  now: number;
  height: number;
  /** What heads the row, so its time never repeats it. */
  group?: TimeGroup['kind'] | null;
  /** Whether documents are picked: the one shown wears no tick for being shown. */
  picked: boolean;
}) {
  const { document: doc, ownerId } = entry;
  const selection = entry.selection && rowSelection(entry.selection, picked);
  const selected = selection?.selected === true;
  const active = useIsActiveDocument(doc.id);
  const others = useDesignData().activityOf(doc.id);
  const { href, root, menu, menuButton } = useDesignEntry({ ...entry, selected, selection }, false);
  const { onClick: select, ...rest } = root;
  const show = () => setActiveDocument(doc.id);
  const picks = (e: MouseEvent) => e.shiftKey || e.ctrlKey || e.metaKey;
  // On its way down to the link, which would otherwise have opened the document by the time the row heard of it.
  // Enter on the link (no pointer behind the click) and a touch do open it, as any link does.
  const onClickCapture = (e: MouseEvent<HTMLElement>) => {
    if (picks(e) || e.detail === 0 || opensAtOnce()) return;
    if (!(e.target as Element).closest('a[href^="/document/"]')) return;
    e.preventDefault();
    e.stopPropagation();
    show();
    selection?.only();
  };
  const onClick = (e: MouseEvent<HTMLElement>) => {
    select?.(e);
    if (!picks(e) && !(e.target as Element).closest('button, input, label, a')) show();
  };
  const twoLines = place !== undefined;
  const quiet = active ? QUIET_TEXT_SHOWN : QUIET_TEXT;
  return (
    <li
      {...rest}
      onClickCapture={onClickCapture}
      onClick={onClick}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest('button, input, label')) assignAppLocation(href);
      }}
      onFocus={(e) => {
        if ((e.target as Element).matches('a[href^="/document/"]')) setActiveDocument(doc.id);
      }}
      data-list-row=""
      data-name={doc.name}
      data-current={active}
      style={{ height: rem(height) }}
      className={`group relative flex cursor-default items-center gap-3 rounded-control px-2 ${ROW_FOCUS} ${
        active ? '' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
      } ${selected && !active ? SELECTED_ROW : ''}`}
    >
      <span className="relative shrink-0">
        <DocumentPicture
          document={doc}
          ownerId={ownerId}
          className={`${twoLines ? 'h-prominent w-14' : 'h-chip w-9'} block overflow-hidden rounded-control border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950`}
        />
        <SelectionCheckbox
          name={doc.name}
          selection={selection}
          className={`design-check ${selection?.anySelected ? '' : 'max-md:hidden'}`}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <DocumentName
            entry={entry}
            href={href}
            className={`flex min-w-0 text-body outline-none ${active ? 'text-brand-800 dark:text-brand-50' : 'text-slate-900 dark:text-slate-50'}`}
          />
          <DocumentMarks document={doc} favourite={entry.favourite === true} />
          <DocumentRowTags documentId={doc.id} dots />
        </span>
        {place ? (
          <span
            className={`truncate text-supporting ${others?.isNew ? 'text-brand-700 dark:text-brand-300' : quiet}`}
          >
            {others ? others.sentence : place.label}
          </span>
        ) : null}
      </span>
      <span className="absolute right-1.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:static pointer-coarse:opacity-100">
        {menuButton}
      </span>
      <time dateTime={new Date(doc.savedAt).toISOString()} className={`${QUIET_ON_HOVER} ${quiet}`}>
        {rowTime(doc.savedAt, group, now)}
      </time>
      {menu}
    </li>
  );
}
