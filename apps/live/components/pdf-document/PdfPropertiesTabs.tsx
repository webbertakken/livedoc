'use client';

// Properties' Security, Fonts and Size tabs (docs/specs/035-pdf-documents/document-tools.md "Security", "Fonts",
// "Size"): each read once as it is first chosen, saying so meanwhile, and saying so where it cannot be; then Security's
// lines and what the file wanted, Fonts' table, and the parts of the file's bytes. Read only, for everyone who reads the document.
import { useEffect, useState } from 'react';
import { FileSize, type PdfFontsRead, type PdfSizeRead } from '@livedoc/pdf-documents';
import { pdfSizeText } from '@/lib/pdf-document/pdf-pill';
import { debugLog } from '@/lib/debug-log';
import {
  FONT_EMBEDDING_WORDS,
  FONT_KIND_WORDS,
  PDF_PROPERTIES_TABS_COPY as COPY,
  pdfPermissionsLimit,
  pdfSecurityLines,
  pdfWantedLines,
  SIZE_PART_WORDS,
  type PdfSecurityShown,
} from '@/lib/pdf-document/pdf-properties-tabs';

type Read<T> = { phase: 'reading' } | { phase: 'failed' } | { phase: 'ready'; read: T };

/** A part of the file read once, as its tab first shows. */
export function useReadOnce<T>(read: () => Promise<T | null>, part: string): Read<T> {
  const [state, setState] = useState<Read<T>>({ phase: 'reading' });
  useEffect(() => {
    let gone = false;
    read().then(
      (answer) => {
        if (!gone) setState(answer ? { phase: 'ready', read: answer } : { phase: 'failed' });
      },
      (error: unknown) => {
        debugLog(`[pdf] properties-failed part=${part}`, String(error));
        if (!gone) setState({ phase: 'failed' });
      },
    );
    return () => {
      gone = true;
    };
  }, [read, part]);
  return state;
}

export function Waiting({ state }: { state: Read<unknown> }) {
  return state.phase === 'reading' ? (
    <p role="status" className="text-body text-(--office-muted)">
      {COPY.reading}
    </p>
  ) : (
    <p role="alert" className="text-body">
      {COPY.failed}
    </p>
  );
}

export function PdfSecurityTab({ read }: { read: () => Promise<PdfSecurityShown | null> }) {
  const state = useReadOnce(read, 'security');
  if (state.phase !== 'ready') return <Waiting state={state} />;
  const shown = state.read;
  const wanted = pdfWantedLines(shown);
  return (
    <div className="grid gap-4" data-pdf-properties-security="">
      <dl className="grid grid-cols-[12rem_1fr] gap-x-3 gap-y-1 text-body">
        {pdfSecurityLines(shown).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-(--office-muted)">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {pdfPermissionsLimit(shown.permissions) ? <p className="text-body">{COPY.kept}</p> : null}
      <section aria-label={COPY.wanted}>
        <h3 className="mb-1 text-body font-medium">{COPY.wanted}</h3>
        {wanted.length === 0 ? (
          <p className="text-body text-(--office-muted)">{COPY.nothing}</p>
        ) : (
          <ul className="grid gap-1 text-body" data-pdf-properties-wanted="">
            {wanted.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function PdfFontsTab({ read }: { read: () => Promise<PdfFontsRead | null> }) {
  const state = useReadOnce(read, 'fonts');
  if (state.phase !== 'ready') return <Waiting state={state} />;
  const { fonts, cut } = state.read;
  if (fonts.length === 0) return <p className="text-body text-(--office-muted)">{COPY.noFonts}</p>;
  const missing = fonts.some((font) => font.embedding === 'not-embedded');
  return (
    <div className="grid gap-2" data-pdf-properties-fonts="">
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-body">
          <thead className="text-(--office-muted)">
            <tr>
              {COPY.fontColumns.map((column) => (
                <th key={column} scope="col" className="py-1 pr-3 font-normal">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fonts.map((font) => (
              <tr key={`${font.name}|${font.kind}|${font.embedding}|${font.encoding}`}>
                <th scope="row" className="py-1 pr-3 font-normal break-all">
                  {font.name}
                </th>
                <td className="py-1 pr-3">{FONT_KIND_WORDS[font.kind]}</td>
                <td className="py-1 pr-3">{FONT_EMBEDDING_WORDS[font.embedding]}</td>
                <td className="py-1 break-all">{font.encoding}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing ? (
        <p className="text-supporting text-(--office-muted)">{COPY.notEmbeddedNote}</p>
      ) : null}
      {cut ? <p className="text-supporting text-(--office-muted)">{COPY.fontsCut}</p> : null}
    </div>
  );
}

export function PdfSizeTab({ read }: { read: () => Promise<PdfSizeRead | null> }) {
  const state = useReadOnce(read, 'size');
  if (state.phase !== 'ready') return <Waiting state={state} />;
  const rows = FileSize.shown(state.read);
  return (
    <div className="grid gap-2" data-pdf-properties-size="">
      <table className="w-full text-left text-body">
        <thead className="text-(--office-muted)">
          <tr>
            {COPY.sizeColumns.map((column) => (
              <th key={column} scope="col" className="py-1 pr-3 font-normal">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ part, bytes, share }) => (
            <tr key={part}>
              <th scope="row" className="py-1 pr-3 font-normal">
                {SIZE_PART_WORDS[part]}
              </th>
              <td className="py-1 pr-3 tabular-nums">{pdfSizeText(bytes)}</td>
              <td className="py-1 tabular-nums">{share}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-supporting text-(--office-muted)">{COPY.sizeNote}</p>
    </div>
  );
}
