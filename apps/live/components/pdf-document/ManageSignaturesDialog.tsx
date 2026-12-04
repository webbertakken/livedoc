'use client';

// Manage signatures (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): the person's kept signatures, then
// their kept initials, each by its picture with Remove, which asks in place first; with none kept, Add signature….
// Removing one leaves every one already placed where it is.
import { useState } from 'react';
import type { CustomStampRecord, SigningKind } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { removeSignature } from '@/lib/pdf-document/make-signature';
import type { ManageSignaturesDialogProps } from '@/lib/pdf-document/usePdfSignTool';

const BUTTON =
  'h-field shrink-0 rounded-control px-2 text-body text-(--office-ink) outline-none hover:bg-(--office-menu-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';

/** Each kind's heading and what Remove asks (signing.md "Drawn signatures": Manage signatures). */
const KINDS: Readonly<Record<SigningKind, { heading: string; one: string; ask: string }>> = {
  signature: {
    heading: 'Signatures',
    one: 'Signature',
    ask: 'Remove this signature? Signatures already placed stay.',
  },
  initials: {
    heading: 'Initials',
    one: 'Initials',
    ask: 'Remove these initials? Initials already placed stay.',
  },
};

export function ManageSignaturesDialog({
  open,
  ownerId,
  kept,
  pictures,
  onClose,
  onAdd,
}: ManageSignaturesDialogProps) {
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const remove = (stamp: CustomStampRecord) => {
    setAsking(null);
    void removeSignature(ownerId, stamp).then((result) =>
      setProblem(result.ok ? null : result.problem),
    );
  };

  const row = (stamp: CustomStampRecord, at: number, kind: SigningKind) => {
    const words = KINDS[kind];
    const name = `${words.one} ${at + 1}`;
    if (asking === stamp.id)
      return (
        <li key={stamp.id}>
          <div
            role="group"
            aria-label={words.ask}
            className="flex flex-wrap items-center gap-2 py-1"
          >
            <span className="min-w-0 flex-1 text-body">{words.ask}</span>
            <button
              type="button"
              className={`${BUTTON} text-(--office-error)`}
              onClick={() => remove(stamp)}
            >
              Remove
            </button>
            <button type="button" className={BUTTON} onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </li>
      );
    const src = pictures.get(stamp.picture.key);
    return (
      <li key={stamp.id} data-kept-signature={stamp.id} className="flex items-center gap-2">
        <span className="flex h-12 flex-1 items-center rounded-control bg-(--pdf-paper) p-1">
          {src ? (
            <img src={src} alt={name} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-supporting text-(--office-muted)">{name}</span>
          )}
        </span>
        <button
          type="button"
          aria-label={`Remove ${name}`}
          className={BUTTON}
          onClick={() => setAsking(stamp.id)}
        >
          Remove
        </button>
      </li>
    );
  };

  const kinds = (['signature', 'initials'] as const)
    .map((kind) => ({ kind, stamps: kept.filter((stamp) => stamp.signing === kind) }))
    .filter(({ stamps }) => stamps.length > 0);

  return (
    <OfficeDialog open={open} onClose={onClose} title="Manage signatures">
      <div className="flex flex-col gap-6">
        {kinds.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-body">You keep no signatures yet.</p>
            <button
              type="button"
              className={`${BUTTON} border border-(--office-line)`}
              onClick={onAdd}
            >
              Add signature…
            </button>
          </div>
        ) : null}
        {kinds.map(({ kind, stamps }) => (
          <section key={kind} aria-label={KINDS[kind].heading} className="flex flex-col gap-2">
            <h3 className="text-body font-medium text-(--office-ink)">{KINDS[kind].heading}</h3>
            <ul className="flex flex-col gap-2">
              {stamps.map((stamp, at) => row(stamp, at, kind))}
            </ul>
          </section>
        ))}
        {problem ? (
          <p role="alert" className="text-body text-(--office-error)">
            {problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
