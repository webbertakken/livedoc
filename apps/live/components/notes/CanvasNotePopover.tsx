'use client';

import dynamic from 'next/dynamic';
import { isBoxed } from '@livedoc/document';
import { useCanvasEditor } from '@/components/canvas/state/canvas-state-context';
import { canonicalNote, noteFieldsEqual } from '@/lib/note-value';
import { track } from '@/lib/telemetry';

const NotePopover = dynamic(() => import('./NotePopover').then((m) => m.NotePopover), {
  ssr: false,
});

// An element's note popover (docs/specs/009-elements/rich-text-notes.md), drawn by the canvas: a note belongs to an
// element on the canvas, and its state is the canvas state's (useEditorNotes, in useCanvasEditing), which also closes
// it once its element can no longer hold it.
export function CanvasNotePopover() {
  const { noteOpenId, setNote, closeNote, activeTab, isReadOnly } = useCanvasEditor();
  if (noteOpenId === null) return null;
  const target = activeTab.elements.find((el) => el.id === noteOpenId);
  if (!target || !isBoxed(target)) return null;
  return (
    <NotePopover
      elementId={target.id}
      initial={target.note ?? ''}
      initialRuns={target.noteRich}
      readOnly={isReadOnly}
      onCommit={(next, runs) => {
        // Compare the CANONICAL forms (the same normalisation `setNote` stores), so reopening a note and clicking away
        // reports nothing, and a formatting-only edit, which leaves the plain mirror identical, still reports.
        const prev = canonicalNote(target.note ?? '', target.noteRich);
        const now = canonicalNote(next, runs);
        setNote(target.id, next, runs);
        if (noteFieldsEqual(prev, now)) return;
        if (!prev.note) track('Note', 'Added');
        else if (!now.note) track('Note', 'Deleted');
        else track('Note', 'Changed');
      }}
      onClose={closeNote}
    />
  );
}
