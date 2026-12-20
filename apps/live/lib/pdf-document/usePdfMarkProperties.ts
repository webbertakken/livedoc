'use client';

// A mark's Properties (docs/specs/035-pdf-documents/marks.md "Changing a mark": Properties): Format > Properties opens
// the side panel on the right, following the selection; a redaction's look when applied (redaction-and-protection.md
// "A redaction mark") changed there too; its subject changed is one step of the person's undo on its
// page, and so is its Angle (Rotate); "Make this look the default" gives its kind's tool its look. Marks are Reviewing's: outside it the panel is
// closed and Format > Properties is not offered. Find's results opening on the right closes it, as it closes them.
import { useMemo, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import type { Mark, NoteGlyph } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import type { PdfChangeableStore } from './pdf-changeable-marks';
import { MARK_KIND_NAMES } from './pdf-mark-change';
import {
  angleOnPage,
  changeGlyph,
  changeSubject,
  defaultLook,
  mayDefaultLook,
} from './pdf-mark-properties';
import { MARK_PROPERTIES } from './pdf-menus';
import { changeRedactionLook, lookPart, type RedactionLookAsked } from './pdf-redaction-look';
import { savePinnedFile } from './pdf-pinned-file';
import { turnMarksOn } from './pdf-mark-turn-step';
import type { PdfDocumentOpen } from './usePdfDocument';
import { usePdfChosenMarks } from './usePdfChosenMarks';
import { fileOwnOf, type PdfMarksChosen } from './usePdfMarkSelection';
import { pageBoxAt } from './usePdfMarkTurns';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'engine' | 'binding' | 'undo'
>;

export type PdfMarkProperties = {
  // Whether the panel shows now.
  readonly open: boolean;
  readonly close: () => void;
  // The one mark selected; null with none or several.
  readonly mark: Mark | null;
  // The subject typed, made the mark's.
  readonly setSubject: (typed: string) => void;
  // A redaction's look when applied changed (redaction-and-protection.md "A redaction mark"); null for any other mark.
  readonly setRedactionLook: ((asked: RedactionLookAsked) => void) | null;
  // A Note's glyph chosen; null where the mark is no Note.
  readonly setGlyph: ((glyph: NoteGlyph) => void) | null;
  // How far the file turns the selected mark's page: its Angle is read and given as the page reads.
  readonly pageTurn: number;
  // The mark turned to the angle given as the page reads, whole degrees snapped already (Properties' Angle).
  readonly setAngle: (to: number) => void;
  // "Make this look the default"; null where the mark's kind takes none.
  readonly makeDefault: (() => void) | null;
  /** A Pinned file's Save file: its bytes saved under its name; answers whether they were. Null for any other mark. */
  readonly saveFile: (() => Promise<boolean>) | null;
  readonly actions: OfficeActions;
  // Changes each time a person opens the panel: focus moves into it.
  readonly focusNonce: number;
};

export function usePdfMarkProperties({
  ready,
  marks,
  marking,
  chosen,
  covered,
  onOpen,
  readFile = null,
}: {
  // Reads a blob the document holds by its key: a Pinned file's bytes; null where none can be read.
  readFile?: ((key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>) | null;
  ready: Ready | null;
  marks: PdfChangeableStore | null;
  // Whether marks may be changed now: Reviewing, for a session that reviews.
  marking: boolean;
  chosen: PdfMarksChosen | null;
  // Whether another panel holds the right now: Find's results.
  covered: boolean;
  // The panel opened: whatever held the right gives it up.
  onOpen: () => void;
}): PdfMarkProperties {
  const [opened, setOpened] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [wasCovered, setWasCovered] = useState(covered);
  // Find's results taking the right close the panel; their closing does not open it again.
  if (covered !== wasCovered) {
    setWasCovered(covered);
    if (covered) setOpened(false);
  }
  const { byPage, page, selected } = usePdfChosenMarks({
    pages: ready?.pages ?? [],
    marks,
    chosen,
  });
  const mark = selected.length === 1 ? selected[0]! : null;
  const open = opened && marking && ready !== null;

  return useMemo((): PdfMarkProperties => {
    const close = () => setOpened(false);
    const setSubject = (typed: string) => {
      if (!ready || !page || !mark) return;
      const changed = ready.undo.step({ page: page.name }, () =>
        changeSubject(ready.binding.doc, mark.id, typed, Date.now(), fileOwnOf(byPage, page.name)),
      );
      if (!changed) return;
      debugLog(`[pdf] mark-subject kind=${mark.kind} cleared=${changed.cleared}`);
      track('Pdf', 'Changed', 'Mark.Subject');
    };
    const setGlyph =
      mark?.kind === 'note'
        ? (glyph: NoteGlyph) => {
            if (!ready || !page) return;
            const changed = ready.undo.step({ page: page.name }, () =>
              changeGlyph(
                ready.binding.doc,
                mark.id,
                glyph,
                Date.now(),
                fileOwnOf(byPage, page.name),
              ),
            );
            if (!changed) return;
            debugLog('[pdf] marks-restyled count=1 look=glyph');
            track('Pdf', 'Changed', 'Mark.Restyled');
          }
        : null;
    const setRedactionLook =
      mark?.kind === 'redaction'
        ? (asked: RedactionLookAsked) => {
            if (!ready || !page) return;
            const changed = ready.undo.step({ page: page.name }, () =>
              changeRedactionLook(
                ready.binding.doc,
                mark.id,
                asked,
                Date.now(),
                fileOwnOf(byPage, page.name),
              ),
            );
            if (!changed) return;
            debugLog(`[pdf] marks-restyled count=1 look=redaction-${lookPart(asked)}`);
            track('Pdf', 'Changed', 'Mark.Restyled');
          }
        : null;
    const setAngle = (to: number) => {
      if (!ready || !page || !mark || !chosen) return;
      void pageBoxAt(ready.engine, chosen.page, page).then((box) =>
        turnMarksOn({
          ready,
          page,
          box,
          ids: [mark.id],
          asked: { to: angleOnPage(to, page.rotation) },
          way: 'angle',
          fileOwn: fileOwnOf(byPage, page.name),
        }),
      );
    };
    const makeDefault =
      mark && mayDefaultLook(mark)
        ? () => {
            defaultLook(mark);
            debugLog(`[pdf] look-defaulted kind=${mark.kind}`);
            track('Pdf', 'Changed', `LookDefault.${MARK_KIND_NAMES[mark.kind]}`);
          }
        : null;
    const saveFile =
      mark?.kind === 'pinned' && readFile
        ? async () => {
            const saved = await savePinnedFile(mark.file, readFile);
            if (saved) track('Pdf', 'Exported', 'PinnedFile');
            return saved;
          }
        : null;
    const actions: OfficeActions =
      ready && marking
        ? {
            [MARK_PROPERTIES]: {
              run: () => {
                if (opened) return close();
                track('UI', 'Opened', 'PdfDocumentPanelProperties');
                setOpened(true);
                setFocusNonce((n) => n + 1);
                onOpen();
              },
              checked: open,
            },
          }
        : {};
    return {
      open,
      close,
      mark,
      setSubject,
      setGlyph,
      setRedactionLook,
      pageTurn: page?.rotation ?? 0,
      setAngle,
      makeDefault,
      saveFile,
      actions,
      focusNonce,
    };
  }, [ready, marking, page, mark, chosen, byPage, opened, open, onOpen, focusNonce, readFile]);
}
