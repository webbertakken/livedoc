'use client';

// Moving pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Keyboard and accessibility", "Errors"):
// Move to…, asking the page number the page goes to and saying where it names no page; on a signed file Editing's
// question first (signing.md "Changes after a signature"); and a polite status saying where the pages went.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { EDIT_ANYWAY_COPY } from '@/lib/pdf-document/pdf-edit-anyway';
import { PdfPageMovesCopy, type PdfPageMoves } from '@/lib/pdf-document/usePdfPageMoves';

export function PdfPageMoveDialogs({ moves }: { moves: PdfPageMoves }) {
  return (
    <>
      {moves.asking ? <MoveToDialog moves={moves} asking={moves.asking} /> : null}
      <OfficeDialog
        open={moves.invalidating !== null}
        onClose={moves.cancel}
        title={EDIT_ANYWAY_COPY.title}
        primary={{ label: EDIT_ANYWAY_COPY.action, onPress: moves.editAnyway }}
      >
        <p className="text-body">{moves.invalidating}</p>
      </OfficeDialog>
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-said="">
        {moves.said}
      </p>
    </>
  );
}

function MoveToDialog({
  moves,
  asking,
}: {
  moves: PdfPageMoves;
  asking: NonNullable<PdfPageMoves['asking']>;
}) {
  const field = useId();
  const problem = useId();
  const [typed, setTyped] = useState(String(asking.from + 1));
  const [refused, setRefused] = useState<string | null>(null);
  const submit = () => setRefused(moves.moveTo(Number(typed.trim())));
  return (
    <OfficeDialog
      open
      onClose={moves.cancel}
      title={PdfPageMovesCopy.title(asking.pages.length, asking.from)}
      primary={{ label: PdfPageMovesCopy.action, onPress: submit }}
    >
      <label htmlFor={field} className="text-supporting text-(--office-muted)">
        {PdfPageMovesCopy.field}
      </label>
      <input
        id={field}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={typed}
        aria-invalid={refused ? true : undefined}
        aria-describedby={refused ? problem : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          setRefused(null);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          submit();
        }}
        className="mt-1 block h-field w-24 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11 pointer-coarse:text-base"
      />
      <p className="mt-1 text-supporting text-(--office-muted)">1 to {moves.count}</p>
      {refused ? (
        <p id={problem} role="alert" className="mt-2 text-body text-(--office-error)">
          {refused}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
