'use client';

// Copy, Cut and Paste of fields built here (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Copy
// and paste): while building, with fields built here selected, Edit > Copy and ⌘C put them on the clipboard as they
// stand, Edit > Cut and ⌘X copy then delete them, one step of undo. A copy's fields pasted (usePdfPaste.ts) land on
// the page in view as objects land, each its own field, building on and them selected, one step of undo. An Editor's
// alone: Editing is.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import {
  ObjectClipboard,
  type ObjectClip,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { browserClipboard, PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { COPY, CUT } from './pdf-menus';
import { pageLanding } from './pdf-object-paste';
import type { PdfFieldClipTarget } from './usePdfFieldBuilding';

/** What a person sees when a paste of fields is not written (building-fields.md "Errors"). */
export const FIELDS_NOT_PASTED =
  'Those fields couldn’t be pasted. The file may hold too many fields.';

/** The open file as a paste of fields reaches it. */
export type PdfFieldClipboardLive = {
  readonly engine: Pick<PdfEngine, 'pageMatrix'>;
  readonly pages: readonly Pick<PageInfo, 'name' | 'width' | 'height'>[];
};

export type PdfFieldClipboard = {
  readonly actions: OfficeActions;
  /** ⌘C and ⌘X on the surface with fields built selected: whether the key was theirs. */
  readonly onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** A copy's fields put on the page in view (usePdfPaste.ts); null outside Editing. */
  readonly land: ((clip: ObjectClip) => Promise<void>) | null;
};

export function usePdfFieldClipboard({
  live,
  target,
  tab,
  page,
  editing,
  onProblem,
  clipboard = browserClipboard,
}: {
  live: PdfFieldClipboardLive | null;
  target: PdfFieldClipTarget;
  // The PDF tab open: where a copy came from, and where it is put.
  tab: string;
  // The page in view, by index: where a paste lands.
  page: number;
  // Whether this person may build fields now: an Editor, in Editing.
  editing: boolean;
  onProblem: (message: string) => void;
  clipboard?: SystemClipboard;
}): PdfFieldClipboard {
  const { selected } = target;
  // The latest of what a paste reads, so a paste begun before a render lands where the person now is.
  const latest = useRef({ live, target, tab, page, onProblem });
  useEffect(() => {
    latest.current = { live, target, tab, page, onProblem };
  });

  const copy = useCallback(
    (cut: boolean) => {
      const from = selected[0]?.page;
      if (!from) return;
      const id = PdfClipboard.freshId();
      const clip: ObjectClip = {
        id,
        source: { tab, page: Math.max(0, live?.pages.findIndex(({ name }) => name === from) ?? 0) },
        cut,
        objects: [],
        marks: [],
        boxes: [],
        fields: selected,
        pictures: new Map(),
      };
      PdfClipboard.hold(id, Promise.resolve(clip));
      const written = ObjectClipboard.text(clip);
      debugLog(`[pdf] built-fields-clipped count=${selected.length} cut=${cut ? 'yes' : 'no'}`);
      void clipboard.write(Promise.resolve(written.text)).catch((error: unknown) => {
        debugLog('[pdf] built-fields-copy-failed', String(error));
      });
      track('Pdf', 'Copied', 'Fields');
      if (cut) target.removeSelected();
    },
    [selected, live, tab, clipboard, target],
  );

  const land = useCallback(async (clip: ObjectClip) => {
    const { live: now, tab: here, page: into, onProblem: say } = latest.current;
    const landing = now ? await pageLanding(now.engine, now.pages, into) : null;
    const steps = ObjectClipboard.steps(clip, here, into, PdfClipboard.pasted(clip.id, here, into));
    const ids = landing
      ? latest.current.target.paste(
          ObjectClipboard.landedFields(clip.fields, steps, landing.down, landing.box),
          into,
        )
      : null;
    if (!ids) {
      debugLog('[pdf] built-fields-paste-refused reason=failed');
      say(FIELDS_NOT_PASTED);
      return;
    }
    track('Pdf', 'Added', 'FieldsPasted');
    debugLog(`[pdf] built-fields-pasted page=${into + 1} count=${ids.length}`);
  }, []);

  const actions = useMemo(
    (): OfficeActions =>
      selected.length > 0
        ? { [COPY]: { run: () => copy(false) }, [CUT]: { run: () => copy(true) } }
        : {},
    [selected.length, copy],
  );

  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const key = event.key.toLowerCase();
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (!command || (key !== 'c' && key !== 'x') || selected.length === 0) return false;
      if ((event.target as Element).closest?.('aside[data-region]')) return false;
      event.preventDefault();
      copy(key === 'x');
      return true;
    },
    [selected.length, copy],
  );

  return { actions, onKey, land: editing ? land : null };
}
