'use client';

// Tools › Manage Form (docs/specs/029-sheets/settings.md "Manage Form", D821): Google's Form menu, for the form whose
// responses land on the open sheet. Edit Form opens the form's document at its Form tab; Go to Live Form opens the
// form link and Send Form copies it, both read from the form's document as its editors read it; Unlink Form is the tab
// menu's. With no form on the open sheet nothing is bound, so every item is dimmed.
import { useMemo } from 'react';
import type { WorkbookForm } from '@livedoc/sheets';
import { useToast } from '@/hooks/ui/useToast';
import { useLatest } from '@/hooks/ui/useLatest';
import { apiFormLink } from '@/lib/api/forms';
import type { WorkbookScope } from '@/lib/api/workbook';
import { openBlankTab } from '@/lib/browser-tab';
import { debugLog } from '@/lib/debug-log';
import { formUrlFor } from '@/lib/form-path';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

/** The submenu's items. */
export const MANAGE_FORM = {
  edit: 'manage-form-edit',
  live: 'manage-form-live',
  send: 'manage-form-send',
  unlink: 'manage-form-unlink',
} as const;

/** The copy (default copy, D821). */
export const FORM_LINK_COPIED = 'Form link copied';
export const FORM_NOT_PUBLISHED = 'This form isn’t published yet.';
export const FORM_ONLY_EDITORS = 'Only the form’s editors can open its link.';
export const FORM_NOT_REACHED = 'The form couldn’t be reached. Try again.';

type Deps = {
  scope: Pick<WorkbookScope, 'ownerId'>;
  /** The form whose responses land on the open sheet, the first connected of several; null for none. */
  form: WorkbookForm | null;
  /** Unlink Form on the open sheet, an Editor's; null for anyone else. */
  unlink: (() => void) | null;
};

type Read = { url: string } | { refused: string };

async function readLink(ownerId: string, form: WorkbookForm): Promise<Read> {
  try {
    const { link } = await apiFormLink(ownerId, form.documentId, form.tabId);
    if (!link) return { refused: FORM_NOT_PUBLISHED };
    if (!link.code) return { refused: FORM_ONLY_EDITORS };
    return { url: formUrlFor(window.location.origin, link.code) };
  } catch (error) {
    debugLog('[workbook] manage form: link not read', { error: String(error) });
    return { refused: FORM_NOT_REACHED };
  }
}

export function useManageForm({ scope, form, unlink }: Deps): OfficeActions {
  const toast = useToast();
  const latest = useLatest({ ownerId: scope.ownerId, toast });
  return useMemo((): OfficeActions => {
    if (!form) return {};
    const used = (type: 'ManageFormEdit' | 'ManageFormLive' | 'ManageFormSend') => {
      debugLog('[workbook] manage form', { type, form: form.documentId });
      track('UI', 'Used', type);
    };
    return {
      [MANAGE_FORM.edit]: {
        run: () => {
          used('ManageFormEdit');
          const tab = openBlankTab();
          if (tab)
            tab.location.href = `/document/${encodeURIComponent(form.documentId)}#t=${encodeURIComponent(form.tabId)}`;
        },
      },
      [MANAGE_FORM.live]: {
        run: () => {
          used('ManageFormLive');
          // Reserved at the press, so no pop-up blocker stops it (D583).
          const tab = openBlankTab();
          if (!tab) return;
          void readLink(latest.current.ownerId, form).then((read) => {
            if ('url' in read) {
              tab.location.href = read.url;
              return;
            }
            tab.close();
            latest.current.toast.error(read.refused);
          });
        },
      },
      [MANAGE_FORM.send]: {
        run: () => {
          used('ManageFormSend');
          void readLink(latest.current.ownerId, form).then(async (read) => {
            if (!('url' in read)) return latest.current.toast.error(read.refused);
            await navigator.clipboard.writeText(read.url);
            latest.current.toast.info(FORM_LINK_COPIED);
          });
        },
      },
      ...(unlink ? { [MANAGE_FORM.unlink]: { run: unlink } } : {}),
    };
  }, [form, unlink, latest]);
}
