// A person's header and footer presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): read from LiveDoc
// once the dialog opens, oldest first, held for the page so every PDF open shares one read; and each change the
// dialog makes: checked here first and said by name, then LiveDoc's at once, the presets as LiveDoc answered. A change
// that fails is said and the presets read again.
import { useEffect, useSyncExternalStore } from 'react';
import {
  HeaderFooterPresets,
  PDF_HEADER_PRESETS_MAX,
  type HeaderFooterPresetRecord,
  type HeaderFooterPresetSettings,
} from '@livedoc/pdf-documents';
import {
  apiCreateHeaderFooterPreset,
  apiDeleteHeaderFooterPreset,
  apiListHeaderFooterPresets,
} from '@/lib/api/header-footer-presets';
import { debugLog } from '@/lib/debug-log';
import { createListeners } from '@/lib/listeners';

export type HeaderFooterPresetsPhase = 'idle' | 'loading' | 'ready' | 'failed';

export type HeaderFooterPresetsRead = {
  readonly phase: HeaderFooterPresetsPhase;
  readonly presets: readonly HeaderFooterPresetRecord[];
};

/** What the dialog says of its presets `(default)`. */
export const HEADER_PRESETS_COPY = {
  preset: 'Preset',
  none: 'None',
  reading: 'Reading presets…',
  readFailed: "Couldn't read your presets.",
  tryAgain: 'Try again',
  saveAs: 'Save as preset…',
  name: 'Preset name',
  save: 'Save',
  cancel: 'Cancel',
  delete: 'Delete preset',
  deleteAsk: (name: string) => `Delete the preset ${name}?`,
  deleteConfirm: 'Delete',
  noName: 'Give the preset a name.',
  taken: 'You have a preset with that name.',
  tooMany: `You can keep at most ${PDF_HEADER_PRESETS_MAX} presets.`,
  failed: "Couldn't save that change. Try again.",
  saved: (name: string) => `Preset ${name} saved.`,
  deleted: (name: string) => `Preset ${name} deleted.`,
} as const;

export type PresetChanged = { readonly ok: true } | { readonly ok: false; readonly problem: string };

const IDLE: HeaderFooterPresetsRead = { phase: 'idle', presets: [] };
const DONE: PresetChanged = { ok: true };
const said = (problem: string): PresetChanged => ({ ok: false, problem });

const reads = new Map<string, HeaderFooterPresetsRead>();
const listeners = createListeners();

const put = (ownerId: string, read: HeaderFooterPresetsRead) => {
  reads.set(ownerId, read);
  listeners.notify();
};

export const headerFooterPresetsOf = (ownerId: string): HeaderFooterPresetsRead =>
  reads.get(ownerId) ?? IDLE;

/** Reads an owner's presets from LiveDoc, once; a read that failed is tried again by the next call. */
export function loadHeaderFooterPresets(ownerId: string): void {
  const { phase, presets } = headerFooterPresetsOf(ownerId);
  if (phase === 'loading' || phase === 'ready') return;
  put(ownerId, { phase: 'loading', presets });
  apiListHeaderFooterPresets(ownerId).then(
    (read) => {
      debugLog(`[pdf] header-presets-read presets=${read.length}`);
      put(ownerId, { phase: 'ready', presets: read });
    },
    (error: unknown) => {
      debugLog('[pdf] header-presets-failed reason=read', String(error));
      put(ownerId, { phase: 'failed', presets: [] });
    },
  );
}

/** An owner's presets, read once `enabled`; none before. */
export function useHeaderFooterPresets(
  ownerId: string,
  enabled: boolean,
): HeaderFooterPresetsRead {
  useEffect(() => {
    if (enabled) loadHeaderFooterPresets(ownerId);
  }, [ownerId, enabled]);
  const read = useSyncExternalStore(
    listeners.subscribe,
    () => headerFooterPresetsOf(ownerId),
    () => IDLE,
  );
  return enabled ? read : IDLE;
}

/** Runs a change on LiveDoc and keeps what it answered; a failure said, and the presets read again. */
async function changed(
  ownerId: string,
  how: 'saved' | 'deleted',
  run: () => Promise<
    (presets: readonly HeaderFooterPresetRecord[]) => readonly HeaderFooterPresetRecord[]
  >,
): Promise<PresetChanged> {
  try {
    const next = await run();
    put(ownerId, { phase: 'ready', presets: next(headerFooterPresetsOf(ownerId).presets) });
    debugLog(`[pdf] header-presets-changed how=${how}`);
    return DONE;
  } catch (error) {
    debugLog(`[pdf] header-presets-failed reason=${how}`, String(error));
    put(ownerId, { phase: 'idle', presets: headerFooterPresetsOf(ownerId).presets });
    loadHeaderFooterPresets(ownerId);
    return said(HEADER_PRESETS_COPY.failed);
  }
}

/** Keeps `settings` as a preset named `typed`, last among them; a name empty or taken, or one too many, is said. */
export function saveHeaderFooterPreset(
  ownerId: string,
  typed: string,
  settings: HeaderFooterPresetSettings,
): Promise<PresetChanged> {
  const name = HeaderFooterPresets.name(typed);
  const { presets } = headerFooterPresetsOf(ownerId);
  if (!name) return Promise.resolve(said(HEADER_PRESETS_COPY.noName));
  if (HeaderFooterPresets.named(presets, name)) return Promise.resolve(said(HEADER_PRESETS_COPY.taken));
  if (presets.length >= PDF_HEADER_PRESETS_MAX)
    return Promise.resolve(said(HEADER_PRESETS_COPY.tooMany));
  const id = HeaderFooterPresets.freshId();
  return changed(ownerId, 'saved', async () => {
    const made = await apiCreateHeaderFooterPreset(ownerId, { id, name, settings });
    return (kept) => [...kept, made];
  });
}

/** Deletes a preset. */
export function deleteHeaderFooterPreset(ownerId: string, id: string): Promise<PresetChanged> {
  return changed(ownerId, 'deleted', async () => {
    await apiDeleteHeaderFooterPreset(ownerId, id);
    return (kept) => kept.filter((preset) => preset.id !== id);
  });
}

/** Forgets every read, for a test. */
export function forgetHeaderFooterPresets(): void {
  reads.clear();
  listeners.notify();
}
