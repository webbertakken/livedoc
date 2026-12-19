'use client';

// The Outline panel's Places tab (docs/specs/035-pdf-documents/objects.md "Named places"): the document's named places,
// each its name over its page, by page and then by name; a press goes to it in every mode. One Tab stop: ↓ and ↑
// move, Home and End go to the first and the last, Enter goes. In Editing, Add place puts one at the view's top left
// and opens its name to rename at once; F2 or the row's menu renames, Delete or the row's menu deletes. The row's menu
// opens from its ⋮ button, a right-click, or Shift+F10 and the context menu key on the place focused.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { lucideEllipsisVertical, lucidePlus } from '@livedoc/icons/lucide';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';
import type { NamedPlace, PageInfo, PlaceId } from '@livedoc/pdf-documents';
import { OfficeContextMenu } from '@/components/office/OfficeContextMenu';
import { OFFICE_PANEL_START } from '@/components/office/OfficePanel';
import type { Point } from '@/lib/office/context-menu-place';
import { PDF_PLACE_MENU, PLACE_DELETE, PLACE_RENAME } from '@/lib/pdf-document/pdf-place-menu';
import type { PdfPlaceEditing } from '@/lib/pdf-document/usePdfPlaceEditing';
import type { PdfPlaces } from '@/lib/pdf-document/usePdfPlaces';

/** Said while the places are read, of a file with none, of one cut short, and of one that cannot be read. */
export const PLACES_COPY = {
  reading: 'Reading places…',
  none: 'This PDF has no named places.',
  cut: 'This PDF has more places than LiveDoc lists (10,000).',
  failed: 'The places couldn’t be read.',
  add: 'Add place',
  more: 'More actions for',
} as const;

const BUTTON =
  'touch-target relative flex h-row items-center gap-1 rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** A place's page as its row says it: its label where the file gives one, else its number. */
function pageText(place: NamedPlace, pages: readonly Pick<PageInfo, 'name' | 'label'>[]): string {
  const at = pages.findIndex((page) => page.name === place.page);
  return `Page ${pages[at]?.label ?? String(at + 1)}`;
}

export function PdfPlacesList({
  places,
  pages,
  editing,
  onGo,
}: {
  places: PdfPlaces;
  pages: readonly Pick<PageInfo, 'name' | 'label'>[];
  /** Adding, renaming and deleting, in Editing for a session that may; null elsewhere. */
  editing: PdfPlaceEditing | null;
  /** A place pressed: go to it. */
  onGo: (place: NamedPlace) => void;
}) {
  const { listed } = places;
  const [focused, setFocused] = useState<PlaceId | null>(null);
  // The place whose name is a field: one just added is named before it is listed, and opens once it is.
  const [renaming, setRenaming] = useState<PlaceId | null>(null);
  const [menu, setMenu] = useState<{ id: PlaceId; at: Point } | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const idBase = useId();

  const ids = listed.map((place) => place.id);
  // The one Tab stop: the place last focused while it is listed, else the first.
  const stop = focused !== null && ids.includes(focused) ? focused : (ids[0] ?? null);
  const shown = editing && renaming !== null && ids.includes(renaming) ? renaming : null;

  // Focuses a row once it is drawn; never where focus has gone to another row meanwhile, which the person chose.
  const focusRow = (id: PlaceId) => {
    const before = document.activeElement;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now !== before && now?.closest('[data-pdf-place]')) return;
      list.current?.querySelector<HTMLElement>(`[data-pdf-place="${CSS.escape(id)}"]`)?.focus();
    });
  };

  if (places.phase === 'reading')
    return (
      <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
        {PLACES_COPY.reading}
      </p>
    );
  if (places.phase === 'failed')
    return (
      <p role="alert" className="px-2 py-2 text-body">
        {PLACES_COPY.failed}
      </p>
    );

  const move = (key: string): PlaceId | null => {
    if (stop === null) return null;
    const at = ids.indexOf(stop);
    if (key === 'ArrowDown') return ids[Math.min(at + 1, ids.length - 1)] ?? null;
    if (key === 'ArrowUp') return ids[Math.max(at - 1, 0)] ?? null;
    if (key === 'Home') return ids[0] ?? null;
    if (key === 'End') return ids.at(-1) ?? null;
    return null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (stop === null || shown !== null) return;
    const place = listed.find((candidate) => candidate.id === stop);
    if (!place) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onGo(place);
      return;
    }
    if (editing && event.key === 'F2') {
      event.preventDefault();
      setRenaming(place.id);
      return;
    }
    if (editing && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
      event.preventDefault();
      const box = (event.target as HTMLElement).getBoundingClientRect();
      setMenu({ id: place.id, at: { x: box.left, y: box.bottom } });
      return;
    }
    if (editing && event.key === 'Delete') {
      event.preventDefault();
      const next = move(ids.indexOf(stop) === ids.length - 1 ? 'ArrowUp' : 'ArrowDown');
      editing.remove(place.id);
      if (next && next !== place.id) {
        setFocused(next);
        focusRow(next);
      }
      return;
    }
    const next = move(event.key);
    if (!next) return;
    event.preventDefault();
    setFocused(next);
    focusRow(next);
  };

  const add = () => {
    if (!editing) return;
    void editing.add().then((id) => {
      if (!id) return;
      setFocused(id);
      setRenaming(id);
    });
  };

  return (
    <>
      {editing ? (
        <div className="px-2 py-2">
          <button type="button" onClick={add} className={BUTTON} data-pdf-place-add>
            <Glyph size={16} units={24}>
              <Prims prims={lucidePlus} />
            </Glyph>
            {PLACES_COPY.add}
          </button>
        </div>
      ) : null}
      {listed.length === 0 ? (
        <p className="px-2 py-2 text-body text-(--office-muted)">{PLACES_COPY.none}</p>
      ) : (
        <div ref={list} role="listbox" aria-label="Places" onKeyDown={onKeyDown} className="py-1">
          {listed.map((place) => (
            <PlaceRow
              key={place.id}
              place={place}
              page={pageText(place, pages)}
              stop={place.id === stop}
              renaming={shown === place.id}
              editing={editing}
              errorId={`${idBase}-error`}
              onFocus={() => setFocused(place.id)}
              onGo={() => onGo(place)}
              onMenu={(at) => setMenu({ id: place.id, at })}
              onRenamed={() => {
                setRenaming(null);
                focusRow(place.id);
              }}
            />
          ))}
        </div>
      )}
      {places.cut ? (
        <p className="px-2 py-2 text-supporting text-(--office-muted)">{PLACES_COPY.cut}</p>
      ) : null}
      {menu && editing ? (
        <OfficeContextMenu
          entries={PDF_PLACE_MENU}
          at={menu.at}
          actions={{
            [PLACE_RENAME]: { run: () => setRenaming(menu.id) },
            [PLACE_DELETE]: { run: () => editing.remove(menu.id) },
          }}
          shortcutOf={() => null}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  );
}

function PlaceRow({
  place,
  page,
  stop,
  renaming,
  editing,
  errorId,
  onFocus,
  onGo,
  onMenu,
  onRenamed,
}: {
  place: NamedPlace;
  page: string;
  stop: boolean;
  renaming: boolean;
  editing: PdfPlaceEditing | null;
  errorId: string;
  onFocus: () => void;
  onGo: () => void;
  onMenu: (at: Point) => void;
  onRenamed: () => void;
}) {
  return (
    <div
      role="option"
      aria-label={`${place.name}, ${page}`}
      aria-selected={stop}
      tabIndex={stop && !renaming ? 0 : -1}
      {...(stop ? { [OFFICE_PANEL_START]: '' } : {})}
      data-pdf-place={place.id}
      onFocus={onFocus}
      onClick={renaming ? undefined : onGo}
      onContextMenu={(event) => {
        if (!editing) return;
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
      className="group flex min-h-row cursor-pointer items-center gap-1 rounded-control px-2 py-1 text-body outline-none pointer-coarse:min-h-11 hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    >
      <div className="min-w-0 flex-1">
        {renaming && editing ? (
          <RenameField place={place} editing={editing} errorId={errorId} onDone={onRenamed} />
        ) : (
          <span className="block truncate">{place.name}</span>
        )}
        <span className="block text-supporting text-(--office-muted)">{page}</span>
      </div>
      {editing && !renaming ? (
        <Tooltip label={`${PLACES_COPY.more} ${place.name}`}>
          <button
            type="button"
            tabIndex={-1}
            // The keys reach the menu from the place itself (Shift+F10); the button is the pointer's.
            aria-hidden="true"
            data-pdf-place-more
            onClick={(event) => {
              event.stopPropagation();
              const box = event.currentTarget.getBoundingClientRect();
              onMenu({ x: box.left, y: box.bottom });
            }}
            className="touch-target relative flex size-chip shrink-0 items-center justify-center rounded-control text-(--office-icon) opacity-0 outline-none group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-(--office-hover) pointer-coarse:opacity-100"
          >
            <Glyph size={16} units={24}>
              <Prims prims={lucideEllipsisVertical} />
            </Glyph>
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}

/** A place's name as a field: Enter or leaving it applies, Escape puts it back; a refusal keeps it open, said under. */
function RenameField({
  place,
  editing,
  errorId,
  onDone,
}: {
  place: NamedPlace;
  editing: PdfPlaceEditing;
  errorId: string;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState(place.name);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  // Escape and Enter end the field before it blurs: the blur that follows applies nothing more.
  const ended = useRef(false);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const apply = (): boolean => {
    const refused = editing.rename(place.id, typed);
    setProblem(refused);
    return refused === null;
  };

  return (
    <>
      <input
        ref={field}
        value={typed}
        aria-label="Place name"
        aria-invalid={problem !== null || undefined}
        aria-describedby={problem !== null ? errorId : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          setProblem(null);
        }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            if (apply()) {
              ended.current = true;
              onDone();
            }
          } else if (event.key === 'Escape') {
            event.preventDefault();
            ended.current = true;
            onDone();
          }
        }}
        onBlur={() => {
          if (ended.current) return;
          if (apply()) onDone();
        }}
        className="h-row w-full rounded-control border border-(--office-line) bg-(--office-ground) px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-invalid:border-(--office-error)"
      />
      {problem !== null ? (
        <span id={errorId} role="alert" className="block text-supporting text-(--office-error)">
          {problem}
        </span>
      ) : null}
    </>
  );
}
