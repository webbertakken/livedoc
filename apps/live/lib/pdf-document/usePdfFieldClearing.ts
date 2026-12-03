'use client';

// Clear all fields (docs/specs/035-pdf-documents/fields.md "Filling", "Share roles", "Errors"): Tools > Fill in's item,
// dimmed where nothing is left to empty; pressed, it asks first, then empties what the person may as one undo step made
// at the page in view. An Editor's empties every fillable field holding a value; a Participant's the values they filled.
import { useCallback, useMemo, useState } from 'react';
import type { FieldValue } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { clearFields, valuesToClear, type PdfFieldEmptied } from './pdf-field-clear';
import { FILL_IN_CLEAR_ALL_FIELDS } from './pdf-menus';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfFormFields } from './usePdfFormFields';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What Clear all fields asks first, an Editor's and a Participant's (fields.md "Errors", (default) copy). */
export const clearFieldsCopy = (editor: boolean, count: number) =>
  editor
    ? { title: 'Clear all fields?', message: 'Every field you can fill is emptied for everyone.' }
    : {
        title: 'Clear your values?',
        message:
          count === 1
            ? 'The 1 value you filled is emptied for everyone.'
            : `The ${count} values you filled are emptied for everyone.`,
      };

export const CLEAR_FIELDS_CONFIRM = 'Clear';

export type PdfFieldClearing = {
  readonly actions: OfficeActions;
  /** What is asked while Clear all fields waits for an answer; null otherwise. */
  readonly asking: { readonly title: string; readonly message: string } | null;
  readonly confirm: () => void;
  readonly cancel: () => void;
};

export function usePdfFieldClearing({
  ready,
  fields,
  filled,
  editor,
  author,
  authorKey,
  page,
  filling,
}: {
  ready: Ready | null;
  fields: PdfFormFields | null;
  filled: ReadonlyMap<string, FieldValue>;
  // An Editor clears every field; a Participant their own values.
  editor: boolean;
  author: string;
  authorKey: string | null;
  // The page in view, by its index: where the step is made.
  page: number;
  filling: boolean;
}): PdfFieldClearing {
  const values = useMemo(
    () =>
      fields
        ? valuesToClear(
            fields,
            filled,
            editor ? { role: 'edit' } : { role: 'participate', key: authorKey },
          )
        : [],
    [fields, filled, editor, authorKey],
  );
  // The values asked about, held while the question is open so an answer clears what was asked.
  const [asked, setAsked] = useState<readonly PdfFieldEmptied[] | null>(null);

  const actions: OfficeActions = useMemo(
    () =>
      filling && fields
        ? {
            [FILL_IN_CLEAR_ALL_FIELDS]: {
              run: () => setAsked(values),
              disabled: values.length === 0,
            },
          }
        : {},
    [filling, fields, values],
  );

  const confirm = useCallback(() => {
    const at = ready?.pages[Math.min(page, ready.pages.length - 1)];
    if (ready && at && asked && asked.length > 0)
      clearFields({
        ready,
        page: at,
        values: asked,
        by: author,
        byKey: authorKey,
        role: editor ? 'edit' : 'participate',
      });
    setAsked(null);
  }, [ready, page, asked, author, authorKey, editor]);
  const cancel = useCallback(() => setAsked(null), []);

  return {
    actions,
    asking: asked ? clearFieldsCopy(editor, asked.length) : null,
    confirm,
    cancel,
  };
}
