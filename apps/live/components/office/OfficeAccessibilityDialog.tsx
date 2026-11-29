'use client';

// Tools > Accessibility (docs/specs/034-text-documents/tools.md "Accessibility settings", docs/specs/029-sheets/
// settings.md "Accessibility settings"): Turn on screen reader support, acting as it is ticked; a kind's own switch
// under it while it is on (a spreadsheet's Announce formula on cell focus), never shown dimmed; then the sentence that
// braille displays and magnifiers need nothing turned on, read in the tab order (a disabled control is skipped or read
// as unavailable); OK closes. The look is (default) until a capture of Google's dialog.
import { Button } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { NATIVE_SUPPORT_SENTENCE } from '@/lib/office/screen-reader-support';

/** A kind's own switch, shown only while screen reader support is on. */
export type AccessibilityExtra = {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (on: boolean) => void;
};

const CHECKBOX = 'size-icon-row shrink-0 accent-(--office-primary)';

export function OfficeAccessibilityDialog({
  screenReader,
  onScreenReader,
  extra,
  onClose,
}: {
  screenReader: boolean;
  onScreenReader: (on: boolean) => void;
  extra?: AccessibilityExtra;
  onClose: () => void;
}) {
  return (
    <OfficeDialog open onClose={onClose} title="Accessibility settings">
      <div className="flex flex-col gap-4 pt-1">
        <label className="flex items-center gap-3 text-body">
          <input
            type="checkbox"
            className={CHECKBOX}
            checked={screenReader}
            onChange={(event) => onScreenReader(event.target.checked)}
          />
          Turn on screen reader support
        </label>
        {screenReader && extra ? (
          <label className="flex items-center gap-3 pl-6 text-body">
            <input
              type="checkbox"
              className={CHECKBOX}
              checked={extra.checked}
              onChange={(event) => extra.onChange(event.target.checked)}
            />
            {extra.label}
          </label>
        ) : null}
        {/* Focusable so Tab reaches it and a screen reader reads it in turn; it does nothing on a press. */}
        <p
          tabIndex={0}
          className="rounded-control text-body text-(--office-muted) focus-visible:outline-2 focus-visible:outline-(--office-primary)"
        >
          {NATIVE_SUPPORT_SENTENCE}
        </p>
        <div className="flex justify-end pt-2">
          <Button onClick={onClose}>OK</Button>
        </div>
      </div>
    </OfficeDialog>
  );
}
