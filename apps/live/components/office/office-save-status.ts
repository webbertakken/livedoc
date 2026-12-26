// The office title row's save status (docs/specs/034-text-documents/editing-surface.md "The title row"): one of six,
// reported by the kind, drawn by the shell with its words and what they mean.
import type { ReactNode } from 'react';

export type OfficeSaveStatus =
  'saving' | 'saved' | 'this-browser' | 'offline' | 'paused' | 'failed';

export const OFFICE_SAVE_STATUS: Record<
  OfficeSaveStatus,
  { words: string; meaning: string | null }
> = {
  saving: { words: 'Saving…', meaning: 'Your latest changes are on their way to LiveDoc.' },
  saved: { words: 'All changes saved', meaning: 'LiveDoc holds every change made here.' },
  'this-browser': {
    words: 'Saved in This Browser',
    // The pill's own sentence, which depends on the browser (lib/this-browser-words.ts).
    meaning: null,
  },
  offline: {
    words: 'Offline: changes are kept in this browser',
    meaning: 'They are sent to LiveDoc as soon as the connection is back.',
  },
  // The day's ceiling (docs/specs/016-platform/written-rows.md "What a person reads").
  paused: {
    words: 'Saving is paused',
    meaning:
      'Very many changes were made from here today. Keep this tab open: yours are saved once saving goes on.',
  },
  failed: {
    words: "Can't save: we keep trying",
    meaning:
      'Your latest changes have not been saved yet. Keep this tab open while LiveDoc tries again.',
  },
};

// The words show beside the glyph only while something is not yet safe (default): saved states are the glyph alone.
export const isUnsettled = (status: OfficeSaveStatus): boolean =>
  status === 'saving' || status === 'offline' || status === 'paused' || status === 'failed';

/**
 * A kind's save status, read and watched by the shell where it draws it (none: nothing shown), so a change redraws the
 * status alone and never the surface around it.
 */
export type OfficeSaveStatusSource = {
  get: () => OfficeSaveStatus | null;
  subscribe: (listener: () => void) => () => void;
  /** More the kind says in the details, drawn while they are open (a text document's last edit); `close` shuts them. */
  details?: (close: () => void) => ReactNode;
};
