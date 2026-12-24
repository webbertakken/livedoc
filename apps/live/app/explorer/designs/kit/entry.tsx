'use client';

// One document in a drawn design, whatever it looks like (docs/specs/013-workspace/explorer-designs.md): its link, its
// menu, its rename field, its part in the selection and the drag, and the keys that work on it.
import Link from 'next/link';
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { useIsMobileViewport } from '@/hooks/ui/useIsMobileViewport';
import { documentGlyphOf } from '@/lib/document-glyph';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import {
  DocumentEntryMenu,
  documentDragProps,
  documentEntryAttributes,
  hrefForDocument,
} from '../../document-row-shared';
import { entrySelectionHandlers, entryToward } from '../../entry-selection';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { HighlightedTitle } from '../../lens/TitleHighlight';
import { ENTRY_ATTRIBUTE } from '../../useExplorerSelection';
import type { PaneDocument } from '../../views';
import { openPeek } from './peek-store';

const LINK = 'a[href^="/document/"]';
const PLAIN_ARROWS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']);

/** Moves the focus from one entry to the next one a plain arrow points at; true when there was one. */
export function focusToward(from: Element, key: string): boolean {
  const link = entryToward(from, key)?.querySelector<HTMLElement>(LINK);
  if (!link) return false;
  link.focus();
  link.closest(`[${ENTRY_ATTRIBUTE}]`)?.scrollIntoView({ block: 'nearest' });
  return true;
}

/** The entry's own keys, then the selection's: arrows move, Space peeks, X selects, F2 renames, Delete bins. */
function entryKeys(
  entry: DocumentEntryProps,
  select: ReturnType<typeof entrySelectionHandlers>,
  arrows: boolean,
) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as Element;
    const plain = !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!target.matches(LINK) || entry.renaming) return select.onKeyDown?.(e);
    if (plain) {
      const act = {
        ' ': () => openPeek(entry.document.id),
        x: () => entry.selection?.toggle('Keyboard'),
        F2: entry.document.shared ? undefined : entry.onStartRename,
        Delete: entry.document.shared ? undefined : entry.onDelete,
      }[e.key];
      if (act) {
        e.preventDefault();
        act();
        return;
      }
      if (arrows && PLAIN_ARROWS.has(e.key) && focusToward(e.currentTarget, e.key)) {
        e.preventDefault();
        return;
      }
    }
    select.onKeyDown?.(e);
  };
}

export function useDesignEntry(
  entry: DocumentEntryProps,
  /** False where the list moves its own focus: a column, whose folders are rows too. */
  arrows = true,
) {
  const { document: doc, renaming, selection, selected = false } = entry;
  const menu = useRowMenu({ disabled: renaming });
  const select = entrySelectionHandlers(selection);
  const phone = useIsMobileViewport();
  return {
    href: hrefForDocument(doc),
    menuOpen: menu.open,
    /** Spread on the entry's root. */
    root: {
      ...documentEntryAttributes(doc.id, selected),
      onClick: select.onClick as ((e: MouseEvent<HTMLElement>) => void) | undefined,
      onKeyDown: entryKeys(entry, select, arrows),
      onContextMenu: menu.onContextMenu,
      ...documentDragProps(doc, renaming, selection?.together),
    },
    menuButton: renaming ? null : (
      <EllipsisTriggerButton {...menu.triggerProps} reveal label={`Menu for ${doc.name}`} />
    ),
    menu: menu.open ? (
      <DocumentEntryMenu
        entry={entry}
        anchor={menu.triggerRef.current}
        onClose={menu.close}
        {...(phone && selection ? { onSelect: () => selection.toggle('Pointer') } : {})}
      />
    ) : null,
  };
}

/** A document's picture, at whatever size its box has. */
export function DocumentPicture({
  document: doc,
  ownerId,
  className,
  style,
}: {
  document: PaneDocument;
  ownerId: string | null;
  className: string;
  /** A size worked out rather than named. */
  style?: CSSProperties;
}) {
  const picture = (
    <DocumentThumbnail
      ownerId={ownerId}
      documentId={doc.id}
      version={doc.savedAt}
      empty={doc.empty}
      glyph={documentGlyphOf(doc)}
      shareCode={doc.shared?.shareCode}
      offline={doc.ownerId === OFFLINE_OWNER_ID}
      className={style ? `${className} h-full` : className}
    />
  );
  return style ? (
    <span className="block" style={style}>
      {picture}
    </span>
  ) : (
    picture
  );
}

/** The name: a link that opens the document, or the field that renames it. */
export function DocumentName({
  entry,
  href,
  className,
  before,
  mark,
  nameClassName = '',
  nameStyle,
  tabIndex,
}: {
  entry: DocumentEntryProps;
  href: string;
  className: string;
  /** The document's picture, when the link holds it too. */
  before?: ReactNode;
  /** The name's own line, when the picture is in the link too. */
  nameClassName?: string;
  nameStyle?: CSSProperties | undefined;
  /** What stands beside the name, inside the link. */
  mark?: ReactNode;
  tabIndex?: number;
}) {
  const { document: doc } = entry;
  if (entry.renaming) {
    const field = (
      <InlineRenameInput
        initial={doc.name}
        ariaLabel={`Rename ${doc.name}`}
        onCommit={entry.onCommitRename}
        onCancel={entry.onCancelRename}
        className="min-w-0 flex-1 rounded-control border border-brand-500 bg-white px-1 py-0 text-body text-slate-900 dark:bg-slate-900 dark:text-slate-100"
      />
    );
    // The picture stays while its name is written.
    return before ? (
      <div className={className}>
        {before}
        <span className="flex min-w-0 items-center" style={nameStyle}>
          {field}
        </span>
      </div>
    ) : (
      field
    );
  }
  return (
    <Link href={href} className={className} {...(tabIndex === undefined ? {} : { tabIndex })}>
      {before}
      <span className={`flex min-w-0 items-center gap-1.5 ${nameClassName}`} style={nameStyle}>
        <span className="truncate">
          <HighlightedTitle name={doc.name} />
        </span>
        {mark}
      </span>
    </Link>
  );
}
