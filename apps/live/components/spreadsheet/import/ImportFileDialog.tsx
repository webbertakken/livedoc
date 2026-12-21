'use client';

// File › Import's dialog (docs/specs/029-sheets/files-and-print.md "Import", D589, D590): the file first (Browse, or
// dropped on the dialog), then its name, the Import Location, a CSV or TSV's text options, and Import Data. While the
// file is read and sent it says how far; a refusal says why, an alert, and the choices stay.
import { useId, useRef, useState, type DragEvent } from 'react';
import { textFileSplitOf, type ImportLocation, type TextImport } from '@livedoc/sheets/files';
import { TextInput } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { SPREADSHEET_FILE_ACCEPT } from '@/lib/spreadsheet/open-spreadsheet-file';
import {
  IMPORT_LOCATION_LABELS,
  IMPORT_FORMATS_LINE,
  SEPARATOR_LABELS,
  customSeparatorOk,
  type SeparatorChoice,
} from '@/lib/spreadsheet/import-words';

const BOX = 'size-icon-row shrink-0 accent-(--office-primary)';
const OPTION = 'flex min-h-row items-center gap-2 text-body pointer-coarse:min-h-11';
const LABEL = 'text-supporting text-(--office-muted)';
const WHY = 'text-supporting text-red-700 dark:text-red-300';

export type ImportChoice = { location: ImportLocation; text: TextImport };

export function ImportFileDialog({
  file,
  onFile,
  busy,
  problem,
  onImport,
  onClose,
}: {
  file: File | null;
  onFile: (file: File) => void;
  // What the title row would say while it runs: "Importing “Q3”… 40%"; null when idle.
  busy: string | null;
  problem: string | null;
  onImport: (choice: ImportChoice) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const input = useRef<HTMLInputElement | null>(null);
  // Insert New Sheet(s) first, as Google's dialog (D589).
  const [location, setLocation] = useState<ImportLocation>('insertSheets');
  const [separator, setSeparator] = useState<SeparatorChoice>('detect');
  const [custom, setCustom] = useState('');
  const [convert, setConvert] = useState(true);
  const [over, setOver] = useState(false);
  const textFile = file !== null && textFileSplitOf(file.name) !== null;
  const ready =
    file !== null && !busy && (!textFile || separator !== 'custom' || customSeparatorOk(custom));
  const choose = () => input.current?.click();
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const first = e.dataTransfer.files[0];
    if (first && !busy) onFile(first);
  };
  const run = () => {
    if (!ready) return;
    const split = separator === 'custom' ? { custom } : separator;
    onImport({ location, text: { split, convert } });
  };
  return (
    <OfficeDialog
      helpArticle="spreadsheetFiles"
      open
      onClose={onClose}
      title="Import File"
      primary={{ label: 'Import Data', onPress: run, disabled: !ready }}
    >
      <div
        className="flex flex-col gap-3 pt-1"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={dropped}
      >
        <input
          ref={input}
          type="file"
          accept={SPREADSHEET_FILE_ACCEPT}
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (picked) onFile(picked);
          }}
        />
        {file ? (
          <div className="flex min-h-row items-center gap-2 text-body">
            <span className="min-w-0 flex-1 truncate" data-import-file>
              {file.name}
            </span>
            <button
              type="button"
              className="touch-target relative rounded-full px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
              disabled={!!busy}
              onClick={choose}
            >
              Change
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={choose}
            className={`flex min-h-32 flex-col items-center justify-center gap-1 rounded-menu border-2 border-dashed px-4 text-center outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${over ? 'border-(--office-primary) bg-(--office-hover)' : 'border-(--office-line)'}`}
          >
            <span className="text-body">Drag a file here, or browse</span>
            <span className={LABEL}>{IMPORT_FORMATS_LINE}</span>
          </button>
        )}
        {file ? (
          <fieldset className="flex flex-col gap-1" disabled={!!busy}>
            <legend className={LABEL}>Import Location</legend>
            {IMPORT_LOCATION_LABELS.map(([value, label]) => (
              <label key={value} className={OPTION}>
                <input
                  type="radio"
                  name={`${ids}-location`}
                  className={BOX}
                  checked={location === value}
                  onChange={() => setLocation(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
        ) : null}
        {textFile ? (
          <fieldset className="flex flex-col gap-1" disabled={!!busy}>
            <legend className={LABEL}>Separator Type</legend>
            {SEPARATOR_LABELS.map(([value, label]) => (
              <label key={value} className={OPTION}>
                <input
                  type="radio"
                  name={`${ids}-separator`}
                  className={BOX}
                  checked={separator === value}
                  onChange={() => setSeparator(value)}
                />
                {label}
              </label>
            ))}
            {separator === 'custom' ? (
              <TextInput
                aria-label="Custom separator"
                value={custom}
                maxLength={1}
                placeholder="|"
                className="ms-7 w-16"
                onChange={(e) => setCustom(e.target.value)}
              />
            ) : null}
          </fieldset>
        ) : null}
        {textFile ? (
          <label className={OPTION}>
            <input
              type="checkbox"
              className={BOX}
              checked={convert}
              disabled={!!busy}
              onChange={(e) => setConvert(e.target.checked)}
            />
            Convert text to numbers, dates and formulas
          </label>
        ) : null}
        {busy ? (
          <p role="status" className={LABEL}>
            {busy}
          </p>
        ) : null}
        {problem ? (
          <p role="alert" className={WHY}>
            {problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
