'use client';

// A page's text boxes while Editing (docs/specs/035-pdf-documents/editing-text.md "Text boxes", "Split and Join"): read
// once its picture is drawn, once a file opened (a replaced stored file opens in another engine), only while the person
// is in Editing, and again as its claims change (a box split or joined, an edit made or taken back); a page drawn again
// in another look keeps the very boxes, so a caret in one stays, and a box read again as it was stays the very box.
// Leaving Editing shows the page as written. A read that fails leaves the page as it was and says so in the log. The
// file's own language comes with them, an added box's ("Typing": Spelling).
import { useEffect, useState } from 'react';
import type { PageClaims, PdfEngine, TextBox } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

type Reader = Pick<PdfEngine, 'pageTextBoxes'>;

/** A page's boxes as read, and the file's own language where it gives one. */
export type PdfPageTextBoxesRead = {
  readonly boxes: readonly TextBox[];
  readonly language?: string;
};

const NO_CLAIMS: PageClaims = [];

/** The boxes read, each kept as the very box read before where it reads as it did. */
const keptFrom = (before: readonly TextBox[], read: readonly TextBox[]): readonly TextBox[] => {
  const was = new Map(before.map((box) => [JSON.stringify([box.lines, box.runs]), box]));
  return read.map((box) => was.get(JSON.stringify([box.lines, box.runs])) ?? box);
};

export function usePdfPageTextBoxes(
  engine: Reader,
  index: number,
  // The page's picture is drawn: the boxes are read after it, never ahead of it.
  drawn: boolean,
  // The person is in Editing.
  editing: boolean,
  // The page's edits' boxes and those grouped by hand.
  claims: PageClaims = NO_CLAIMS,
): PdfPageTextBoxesRead | null {
  const [held, setHeld] = useState<{
    from: Reader;
    claims: string;
    read: PdfPageTextBoxesRead;
  } | null>(null);
  const key = JSON.stringify(claims);
  const own = held?.from === engine ? held : null;
  const read = own?.claims === key;
  useEffect(() => {
    if (!drawn || !editing || read) return;
    let gone = false;
    engine
      .pageTextBoxes(index, claims)
      .then((answer) => {
        if (gone) return;
        setHeld((before) => ({
          from: engine,
          claims: key,
          read: {
            boxes: keptFrom(before?.from === engine ? before.read.boxes : [], answer?.boxes ?? []),
            ...(answer?.language ? { language: answer.language } : {}),
          },
        }));
      })
      .catch((error: unknown) => {
        debugLog(`[pdf] boxes-failed page=${index + 1}`, error);
      });
    return () => {
      gone = true;
    };
  }, [drawn, read, editing, engine, index, claims, key]);
  return editing && own ? own.read : null;
}
