'use client';

// A protected PDF's password asked in its row (docs/specs/035-pdf-documents/organising-pages.md "Inserting",
// "Deleting, extracting and replacing"): what it asks, its open password or its permissions password, a password field
// and Unlock; Enter unlocks, never the dialog's primary. A wrong one is an alert under the field, by the file's name.
import { useId, useState } from 'react';
import { PdfInsertFromPdfCopy, type InsertFile } from '@/lib/pdf-document/pdf-insert-from-pdf';
import { COMBINE_FIELD, COMBINE_WORD_BUTTON } from './PdfCombineFilesDialogs';

export function PdfFileLockRow({
  file,
  lock,
  busy,
  asks,
  onUnlock,
}: {
  file: Pick<InsertFile, 'name'>;
  lock: NonNullable<InsertFile['lock']>;
  busy: boolean;
  /** What the row says the password is for, by what the file asks. */
  asks: { readonly open: string; readonly permissions: string };
  onUnlock: (password: string) => void;
}) {
  const lockId = useId();
  const [password, setPassword] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-full text-supporting text-(--office-muted)">
        {lock.asks === 'permissions' ? asks.permissions : asks.open}
      </p>
      <label htmlFor={lockId} className="text-supporting text-(--office-muted)">
        {PdfInsertFromPdfCopy.password}
      </label>
      <input
        id={lockId}
        type="password"
        autoComplete="off"
        value={password}
        disabled={busy}
        aria-invalid={lock.wrong ? true : undefined}
        onChange={(event) => setPassword(event.target.value)}
        onKeyDown={(event) => {
          // Enter unlocks the file, never the dialog's primary.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (password) onUnlock(password);
        }}
        className={`${COMBINE_FIELD} w-48`}
      />
      <button
        type="button"
        disabled={busy || password === ''}
        onClick={() => onUnlock(password)}
        className={COMBINE_WORD_BUTTON}
      >
        {PdfInsertFromPdfCopy.unlock}
      </button>
      {lock.wrong ? (
        <p role="alert" className="w-full text-supporting text-(--office-error)">
          {lock.asks === 'permissions'
            ? PdfInsertFromPdfCopy.wrongPermissions(file.name)
            : PdfInsertFromPdfCopy.wrongOpen(file.name)}
        </p>
      ) : null}
    </div>
  );
}
