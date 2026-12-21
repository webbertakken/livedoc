'use client';

// Tools › Activity Dashboard (docs/specs/029-sheets/settings.md "Activity Dashboard"): who edited the spreadsheet,
// the most recent first, read from its history when the dialog opens. Edits alone: an open is private to the person
// who made it, so the dialog says nothing of views (D586).
import { useCallback, useEffect, useState } from 'react';
import type { SheetActivityDto } from '@livedoc/api-schema';
import { Button, Tooltip } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { lastEditAgo } from '@/lib/office/edit-ago';
import { editorColour, VERSION_SOMEONE } from '@/lib/office/office-version-list';

/** The dialog's copy (default copy, D587). */
export const ACTIVITY_EMPTY = 'No edits are recorded yet.';
export const ACTIVITY_FAILED = 'Couldn’t load the activity.';
export const activityTrimmedLine = (keptFrom: number): string =>
  `Edits before ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(keptFrom)} aren’t kept.`;
const fullTime = (at: number) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(at);

type Step =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'read'; readonly activity: SheetActivityDto };

export function SpreadsheetActivityDialog({
  read,
  onClose,
  now = () => Date.now(),
}: {
  /** The activity as the api answers it; throws when it cannot. */
  read: () => Promise<SheetActivityDto>;
  onClose: () => void;
  now?: () => number;
}) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [asks, setAsks] = useState(0);
  const retry = useCallback(() => {
    setStep({ kind: 'loading' });
    setAsks((n) => n + 1);
  }, []);
  useEffect(() => {
    let live = true;
    read().then(
      (activity) => {
        if (live) setStep({ kind: 'read', activity });
      },
      () => {
        if (live) setStep({ kind: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [read, asks]);

  const at = now();
  return (
    <OfficeDialog helpArticle="spreadsheetReview" open onClose={onClose} title="Activity Dashboard">
      <div className="flex flex-col gap-4 pt-1" aria-busy={step.kind === 'loading'}>
        <h3 className="text-body font-medium">Editors</h3>
        {step.kind === 'loading' ? <p className="text-body">Loading…</p> : null}
        {step.kind === 'failed' ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-body text-(--office-error)">
              {ACTIVITY_FAILED}
            </p>
            <Button variant="secondary" size="xs" onClick={retry}>
              Retry
            </Button>
          </div>
        ) : null}
        {step.kind === 'read' && step.activity.editors.length === 0 ? (
          <p className="text-body">{ACTIVITY_EMPTY}</p>
        ) : null}
        {step.kind === 'read' && step.activity.editors.length > 0 ? (
          <ul className="flex max-h-80 flex-col gap-3 overflow-y-auto">
            {step.activity.editors.map((editor) => (
              <li key={editor.key} className="flex items-center gap-3 text-body">
                <span
                  data-editor-dot
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full bg-(--editor-colour)"
                  style={{ '--editor-colour': editorColour(editor.color) } as React.CSSProperties}
                />
                <span className="min-w-0 flex-1 truncate">{editor.name ?? VERSION_SOMEONE}</span>
                <Tooltip label={fullTime(editor.lastEditedAt)}>
                  <time
                    dateTime={new Date(editor.lastEditedAt).toISOString()}
                    className="shrink-0 text-(--office-muted)"
                  >
                    Last edited {lastEditAgo(editor.lastEditedAt, at)}
                    <span className="sr-only">, {fullTime(editor.lastEditedAt)}</span>
                  </time>
                </Tooltip>
              </li>
            ))}
          </ul>
        ) : null}
        {step.kind === 'read' && step.activity.keptFrom !== null ? (
          <p className="text-body text-(--office-muted)">
            {activityTrimmedLine(step.activity.keptFrom)}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
