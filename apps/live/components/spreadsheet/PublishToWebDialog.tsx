'use client';

// File › Share › Publish to Web (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing", D704): the
// whole workbook, published while it has a view link to All tabs; its Link and its Embed, opening on a sheet chosen,
// never scoped to it. The page owns the links; this draws the choices and hands out the addresses.
import { useId, useState } from 'react';
import { OfficeCopyField } from '@/components/office/OfficeCopyField';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { OfficeDialogTabs, officeTabPanel } from '@/components/office/OfficeDialogTabs';
import { publishedAddress } from '@/lib/spreadsheet/publish-to-web';
import { track } from '@/lib/telemetry';

type Form = 'link' | 'embed';

const FORMS = [
  ['link', 'Link'],
  ['embed', 'Embed'],
] as const;

// Stop publishing, a quiet pill beside what it does.
const STOP =
  'touch-target relative shrink-0 rounded-full border border-(--office-line) px-4 py-1.5 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';

// The Opens on choice that adds no `#t=`: the workbook's own first sheet.
const FIRST_SHEET = 'first';

export function PublishToWebDialog({
  origin,
  sheets,
  code,
  passwordSet,
  busy,
  failure,
  onPublish,
  onStop,
  onClose,
}: {
  origin: string;
  // The sheets shown in the sheet bar, in its order.
  sheets: readonly { id: string; name: string }[];
  // The published link's code; null while the workbook is not published.
  code: string | null;
  passwordSet: boolean;
  // Publishing or stopping is under way.
  busy: boolean;
  failure: string | null;
  onPublish: () => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState<Form>('link');
  const [opensOn, setOpensOn] = useState<string>(FIRST_SHEET);
  const sheet = sheets.find((s) => s.id === opensOn) ?? null;
  const address = code ? publishedAddress(origin, code, sheet?.id ?? null, form) : null;
  return (
    <OfficeDialog
      helpArticle="spreadsheetFiles"
      open
      onClose={onClose}
      title="Publish to the web"
      primary={
        code
          ? undefined
          : { label: busy ? 'Publishing…' : 'Publish', disabled: busy, onPress: onPublish }
      }
    >
      <div data-publish-to-web="" className="flex flex-col gap-3 pt-1">
        <p className="text-body">
          Anyone with the link can see this spreadsheet, without signing in. It stays up to date as
          the spreadsheet changes.
        </p>
        <OfficeDialogTabs id={id} label="Publish as" tabs={FORMS} value={form} onChange={setForm} />
        <div {...officeTabPanel(id, form)} className="flex flex-col gap-3">
          <OfficeDialogSelect
            label="Opens on"
            value={sheet ? sheet.id : FIRST_SHEET}
            options={[FIRST_SHEET, ...sheets.map((s) => s.id)]}
            labelOf={(option) =>
              option === FIRST_SHEET
                ? 'First sheet'
                : (sheets.find((s) => s.id === option)?.name ?? option)
            }
            onChange={setOpensOn}
          />
          <p className="text-supporting text-(--office-muted)">
            {sheet ? `Opens on ${sheet.name}. ` : ''}Every sheet is visible.
          </p>
          {address ? (
            <OfficeCopyField
              key={address}
              label={form === 'link' ? 'Link' : 'Embed code'}
              value={address}
              onCopied={() =>
                form === 'link'
                  ? track('UI', 'Copied', 'ShareLink')
                  : track('UI', 'Copied', 'EmbedCode')
              }
            />
          ) : null}
        </div>
        {passwordSet ? (
          <p className="text-body text-(--office-muted)">
            People are asked for the share password.
          </p>
        ) : null}
        {code ? (
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-supporting text-(--office-muted)">
              Stop publishing turns off every view link to this spreadsheet, in Share too.
            </p>
            <button type="button" disabled={busy} onClick={onStop} className={STOP}>
              Stop publishing
            </button>
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="text-body text-(--office-error)">
            {failure}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
