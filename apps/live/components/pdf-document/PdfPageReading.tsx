'use client';

// A page's text for assistive technology (docs/specs/035-pdf-documents/accessibility.md "The accessible tree"): while
// the page is near view, the file's tags where they cover the page, else its text in the file's order as paragraphs,
// joined exactly as Copy joins a whole page. Both read the same page texts the selection uses, so the tree and the
// selection never disagree. Hidden from sight; gone with the page's picture, so a long file's tree stays small.
// A scanned page reads its recognised words in a group named for them, or, waiting to be recognised, says so.
import { useContext, useEffect, useState } from 'react';
import { PageTags, PageText, TextRange, type PageName, type TagNode } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageTexts } from '@/lib/pdf-document/pdf-page-texts';
import { PdfScanReadingContext } from '@/lib/pdf-document/pdf-scan-reading';
import { PdfPageTags } from './PdfPageTags';

/** A page's landmark name: its number of the count, with the file's own label where it gives one. */
export const pageRegionName = (index: number, count: number, label: string | null): string =>
  `Page ${index + 1} of ${count}${label ? ` (${label})` : ''}`;

/** What a scanned page with no text says (accessibility.md "The accessible tree"). */
export const scanWaitingSentence = (index: number): string =>
  `Page ${index + 1}, a scanned page with no text. Recognise text to read it.`;

/** The group a scanned page's recognised words read in. */
export const RECOGNISED_TEXT_GROUP = 'Recognised text';

type Read = { tags: readonly TagNode[] } | { paragraphs: readonly string[]; recognised?: true };

export function PdfPageReading({
  index,
  name,
  texts,
  wanted,
}: {
  index: number;
  /** The page's name, by which its scan is known; none where no scan is read. */
  name?: PageName;
  texts: PdfPageTexts | null;
  /** Whether the page is near view. */
  wanted: boolean;
}) {
  const [read, setRead] = useState<{ from: PdfPageTexts; read: Read } | null>(null);
  const scans = useContext(PdfScanReadingContext);
  const waiting = name !== undefined && scans.waiting.has(name);
  const recognised = name !== undefined && scans.recognised.has(name);

  useEffect(() => {
    if (!wanted || !texts) return;
    let gone = false;
    const where = `page=${index + 1}`;
    // The sentence is drawn from what the scans say; nothing is read.
    if (waiting) {
      debugLog(`[pdf] tree source=none ${where} nodes=1 tags=absent`);
      return;
    }
    void Promise.all([texts.read(index), texts.tags(index)]).then(([held, tags]) => {
      if (gone) return;
      // Text whose font maps no characters reads as "unreadable text", once a run, never as the guess shown there.
      const page = held ? PageText.readAloud(held) : null;
      const unreadable = held && held.unmapped.length > 0 ? ' unreadable=true' : '';
      if (recognised) {
        const paragraphs = page ? TextRange.paragraphs(page) : [];
        debugLog(`[pdf] tree source=recognised ${where} nodes=${paragraphs.length} tags=absent`);
        setRead({ from: texts, read: { paragraphs, recognised: true } });
        return;
      }
      const reading = PageTags.read(tags, page);
      if (reading.source === 'tags') {
        debugLog(`[pdf] tree source=tags ${where} nodes=${reading.count} tags=used${unreadable}`);
        setRead({ from: texts, read: { tags: reading.nodes } });
        return;
      }
      const paragraphs = page ? TextRange.paragraphs(page) : [];
      const source = paragraphs.length > 0 ? 'geometry' : 'none';
      debugLog(
        `[pdf] tree source=${source} ${where} nodes=${paragraphs.length} tags=${reading.why}${unreadable}`,
      );
      setRead({ from: texts, read: { paragraphs } });
    });
    return () => {
      gone = true;
      setRead(null);
    };
  }, [index, texts, wanted, waiting, recognised]);

  if (wanted && texts && waiting)
    return (
      <div className="sr-only">
        <p>{scanWaitingSentence(index)}</p>
      </div>
    );
  const shown = wanted && read?.from === texts ? read.read : null;
  if (!shown) return null;
  if ('tags' in shown) {
    return (
      <div className="sr-only">
        <PdfPageTags nodes={shown.tags} />
      </div>
    );
  }
  if (shown.paragraphs.length === 0) return null;
  const paragraphs = shown.paragraphs.map((paragraph, at) => <p key={at}>{paragraph}</p>);
  return (
    <div className="sr-only">
      {shown.recognised ? (
        <div role="group" aria-label={RECOGNISED_TEXT_GROUP}>
          {paragraphs}
        </div>
      ) : (
        paragraphs
      )}
    </div>
  );
}
