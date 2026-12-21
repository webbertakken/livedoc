'use client';

// What a person is told of their own changes the live document did not keep (live-editing-and-storage.md "Limits"):
// one dropped where it was made, with why for their level, and changes lost on the way.
import { useEffect, type RefObject } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import type { PdfDocumentRefusal } from './pdf-document-bus';
import { droppedChangeCopy, lostChangesCopy } from './pdf-surface-copy';

type Signals = {
  readonly onDropped: (listener: (refusal: PdfDocumentRefusal) => void) => () => void;
  readonly onLost: (listener: (count: number) => void) => () => void;
};

export function usePdfChangeProblems(
  // The open document's signals; none until it is open.
  ready: Signals | null,
  // The person's level as it is now, read as a change is dropped.
  level: RefObject<{ readonly level: AccessLevel }>,
  onProblem: (problem: string) => void,
): void {
  const onDropped = ready?.onDropped ?? null;
  useEffect(
    () => onDropped?.((refusal) => onProblem(droppedChangeCopy(refusal, level.current.level))),
    [onDropped, level, onProblem],
  );
  const onLost = ready?.onLost ?? null;
  useEffect(() => onLost?.((count) => onProblem(lostChangesCopy(count))), [onLost, onProblem]);
}
