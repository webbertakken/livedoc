'use client';

// A page's text for assistive technology (docs/specs/035-pdf-documents/accessibility.md "The accessible tree"): while
// the page is near view, the file's tags where they cover the page, else its text in the file's order as paragraphs,
// joined exactly as Copy joins a whole page. Both read the same page texts the selection uses, so the tree and the
// selection never disagree. Hidden from sight; gone with the page's picture, so a long file's tree stays small.
// A scanned page reads its recognised words in a group named for them, or, waiting to be recognised, says so.
// Its text is traced to the page's, so what the canvas selects and finds is marked where it lies in the tree.
import { useContext, useEffect, useMemo, useState } from 'react';
import {
  PageTags,
  PageText,
  TextMarks,
  TextRange,
  TracedText,
  type PageName,
  type TagNode,
  type TextSpan,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageTexts } from '@/lib/pdf-document/pdf-page-texts';
import { PdfScanReadingContext } from '@/lib/pdf-document/pdf-scan-reading';
import { PdfPageTags } from './PdfPageTags';
import { PdfTreeText } from './PdfTreeText';

/** A page's landmark name: its number of the count, with the file's own label where it gives one. */
export const pageRegionName = (index: number, count: number, label: string | null): string =>
  `Page ${index + 1} of ${count}${label ? ` (${label})` : ''}`;

/** What a scanned page with no text says (accessibility.md "The accessible tree"). */
export const scanWaitingSentence = (index: number): string =>
  `Page ${index + 1}, a scanned page with no text. Recognise text to read it.`;

/** The group a scanned page's recognised words read in. */
export const RECOGNISED_TEXT_GROUP = 'Recognised text';

type Read = { length: number } & (
  | { tags: readonly TagNode<TracedText>[] }
  | { paragraphs: readonly TracedText[]; recognised?: true }
);

type FoundSpans = { readonly found: readonly TextSpan[]; readonly current: readonly TextSpan[] };

const NO_SPANS: readonly TextSpan[] = [];

// A tag node's texts traced one step further, from the page read aloud to the page's own text.
const nodeThrough = (node: TagNode<TracedText>, origins: Int32Array): TagNode<TracedText> => ({
  ...node,
  kids: node.kids.map((kid) =>
    'origins' in kid ? TracedText.through(kid, origins) : nodeThrough(kid, origins),
  ),
});

export function PdfPageReading({
  index,
  name,
  texts,
  wanted,
  selected = NO_SPANS,
  found = null,
}: {
  index: number;
  /** The page's name, by which its scan is known; none where no scan is read. */
  name?: PageName;
  texts: PdfPageTexts | null;
  /** Whether the page is near view. */
  wanted: boolean;
  /** The text selected on the page, as spans of its text. */
  selected?: readonly TextSpan[];
  /** Find's matches in the page's text, as spans of it. */
  found?: FoundSpans | null;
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
      const aloud = held ? PageText.readAloudTraced(held) : null;
      const page = aloud?.page ?? null;
      const length = held?.text.length ?? 0;
      const paragraphsOf = () =>
        aloud
          ? TextRange.paragraphsTraced(aloud.page).map((one) =>
              TracedText.through(one, aloud.origins),
            )
          : [];
      const unreadable = held && held.unmapped.length > 0 ? ' unreadable=true' : '';
      if (recognised) {
        const paragraphs = paragraphsOf();
        debugLog(`[pdf] tree source=recognised ${where} nodes=${paragraphs.length} tags=absent`);
        setRead({ from: texts, read: { length, paragraphs, recognised: true } });
        return;
      }
      const reading = PageTags.readTraced(tags, page);
      if (reading.source === 'tags') {
        debugLog(`[pdf] tree source=tags ${where} nodes=${reading.count} tags=used${unreadable}`);
        const nodes = aloud
          ? reading.nodes.map((node) => nodeThrough(node, aloud.origins))
          : reading.nodes;
        setRead({ from: texts, read: { length, tags: nodes } });
        return;
      }
      const paragraphs = paragraphsOf();
      const source = paragraphs.length > 0 ? 'geometry' : 'none';
      debugLog(
        `[pdf] tree source=${source} ${where} nodes=${paragraphs.length} tags=${reading.why}${unreadable}`,
      );
      setRead({ from: texts, read: { length, paragraphs } });
    });
    return () => {
      gone = true;
      setRead(null);
    };
  }, [index, texts, wanted, waiting, recognised]);

  const shownRead = wanted && read?.from === texts ? read.read : null;
  // What is selected and found, laid over the page's text; null where nothing is.
  const length = shownRead?.length ?? 0;
  const layer = useMemo(() => {
    const marks = {
      selected,
      found: found?.found ?? NO_SPANS,
      current: found?.current ?? NO_SPANS,
    };
    return length === 0 || TextMarks.empty(marks) ? null : TextMarks.layer(marks, length);
  }, [selected, found, length]);
  useEffect(() => {
    if (!layer) return;
    const count = (spans: readonly TextSpan[]) => spans.length;
    debugLog(
      `[pdf] tree-marked page=${index + 1} selected=${count(selected)} found=${count(found?.found ?? NO_SPANS)} current=${count(found?.current ?? NO_SPANS) > 0 ? 1 : 0}`,
    );
  }, [layer, index, selected, found]);

  if (wanted && texts && waiting)
    return (
      <div className="sr-only">
        <p>{scanWaitingSentence(index)}</p>
      </div>
    );
  const shown = shownRead;
  if (!shown) return null;
  if ('tags' in shown) {
    return (
      <div className="sr-only">
        <PdfPageTags nodes={shown.tags} layer={layer} />
      </div>
    );
  }
  if (shown.paragraphs.length === 0) return null;
  const paragraphs = shown.paragraphs.map((paragraph, at) => (
    <p key={at}>
      <PdfTreeText text={paragraph} layer={layer} />
    </p>
  ));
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
