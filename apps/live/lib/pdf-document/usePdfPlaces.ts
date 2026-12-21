'use client';

// A PDF document's named places (docs/specs/035-pdf-documents/objects.md "Named places"): the file's, read once for
// each drawer (a replaced stored file reads them again), and the live changes' added, renamed and deleted, listed
// as the Places tab shows them and as a link to one is followed, for everyone at once.
import { useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  NamedPlace,
  PdfLiveChanges,
  type FilePlace,
  type PageInfo,
  type PdfEngine,
  type PlaceEntry,
  type PlaceId,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

/** The places as listed: still being read, unreadable, or read (and whether the file holds more than were read). */
export type PdfPlaces = {
  readonly phase: 'reading' | 'failed' | 'ready';
  readonly listed: readonly NamedPlace[];
  readonly cut: boolean;
};

type FileRead =
  | { readonly by: unknown; readonly phase: 'failed' }
  | {
      readonly by: unknown;
      readonly phase: 'ready';
      readonly places: readonly FilePlace[];
      readonly cut: boolean;
    };

type LiveRead = {
  readonly entries: ReadonlyMap<PlaceId, PlaceEntry>;
  readonly removed: ReadonlySet<string>;
};

const NO_LIVE: LiveRead = { entries: new Map(), removed: new Set() };
const NONE: readonly NamedPlace[] = [];

function liveOf(doc: Y.Doc): LiveRead {
  const removed = new Set<string>();
  for (const [id, kind] of PdfLiveChanges.removed(doc)) if (kind === 'place') removed.add(id);
  return { entries: PdfLiveChanges.placeEntries(doc), removed };
}

export function usePdfPlaces(
  engine: Pick<PdfEngine, 'places'> | null,
  // What the file is read through: a new one (a replaced stored file) reads the places again.
  drawnBy: unknown,
  doc: Y.Doc | null,
  pages: readonly Pick<PageInfo, 'name'>[] | null,
): PdfPlaces {
  const [file, setFile] = useState<FileRead | null>(null);
  const [live, setLive] = useState<{ doc: Y.Doc; read: LiveRead } | null>(null);

  useEffect(() => {
    if (!engine) return undefined;
    let gone = false;
    engine.places().then(
      (read) => {
        if (!gone) setFile({ by: drawnBy, phase: 'ready', places: read.places, cut: read.cut });
      },
      (error: unknown) => {
        debugLog('[pdf] places-failed', String(error));
        if (!gone) setFile({ by: drawnBy, phase: 'failed' });
      },
    );
    return () => {
      gone = true;
    };
  }, [engine, drawnBy]);

  useEffect(() => {
    if (!doc) return undefined;
    const roots = [doc.getMap('places'), doc.getMap('removed')];
    const update = () => setLive({ doc, read: liveOf(doc) });
    update();
    for (const root of roots) root.observeDeep(update);
    return () => {
      for (const root of roots) root.unobserveDeep(update);
    };
  }, [doc]);

  const held = file && file.by === drawnBy ? file : null;
  const read = live && live.doc === doc ? live.read : NO_LIVE;
  const listed = useMemo(
    () =>
      held?.phase === 'ready' && pages
        ? NamedPlace.list(
            held.places,
            read.entries,
            read.removed,
            pages.map((page) => page.name),
          )
        : NONE,
    [held, read, pages],
  );
  if (!held) return { phase: 'reading', listed: NONE, cut: false };
  if (held.phase === 'failed') return { phase: 'failed', listed: NONE, cut: false };
  return { phase: 'ready', listed, cut: held.cut };
}
