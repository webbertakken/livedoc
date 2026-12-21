'use client';

// Review recognised text's dialog (docs/specs/035-pdf-documents/scans.md "Reviewing recognised text"): "Word 3 of 41,
// page 2" as a polite live region, the word's picture beside Read as, holding what was read; Accept keeps it and moves
// on (Enter too), Skip moves on, Cancel ends it; after the last word, "Every word has been reviewed." with Done.
import { useEffect, useRef, useState } from 'react';
import type { PdfEngine } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { debugLog } from '@/lib/debug-log';
import { paintPicture } from '@/lib/pdf-document/pdf-paint';
import { wordTile, type ReviewWord } from '@/lib/pdf-document/pdf-recognised-review';
import type { PdfRecognisedReviewing } from '@/lib/pdf-document/usePdfRecognisedReview';

export const REVIEW_TITLE = 'Review recognised text';
export const REVIEW_DONE = 'Every word has been reviewed.';
export const WORD_PICTURE_NAME = 'The word as scanned';

type WordEngine = Pick<PdfEngine, 'pageMatrix' | 'drawTile'>;

function WordPicture({ engine, word }: { engine: WordEngine | null; word: ReviewWord }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!engine) return;
    let gone = false;
    void (async () => {
      const matrix = await engine.pageMatrix(word.index);
      const tile = matrix ? wordTile(matrix, word.box) : null;
      const drawn = tile ? await engine.drawTile(word.index, tile.scale, 0, tile.rect) : null;
      if (gone) return;
      if (drawn && canvas.current) paintPicture(canvas.current, drawn);
      else debugLog(`[pdf] recognised-word-picture-failed page=${word.index + 1}`);
    })();
    return () => {
      gone = true;
    };
  }, [engine, word]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={WORD_PICTURE_NAME}
      className="max-h-24 max-w-full self-start rounded-control border border-(--office-line)"
    />
  );
}

function Word({
  reviewing,
  engine,
  word,
  total,
}: {
  reviewing: PdfRecognisedReviewing;
  engine: WordEngine | null;
  word: ReviewWord;
  total: number;
}) {
  const [text, setText] = useState(word.text);
  return (
    <OfficeDialog
      open
      onClose={reviewing.close}
      title={REVIEW_TITLE}
      primary={{
        label: 'Accept',
        onPress: () => reviewing.accept(text),
        disabled: text.trim() === '',
      }}
      secondary={{ label: 'Skip', onPress: reviewing.skip }}
    >
      <div className="flex flex-col gap-3 pt-1">
        <p role="status" aria-live="polite" className="text-supporting text-(--office-muted)">
          Word {(reviewing.position + 1).toLocaleString('en-GB')} of {total.toLocaleString('en-GB')}
          , page {word.index + 1}
        </p>
        <WordPicture engine={engine} word={word} />
        <label className="flex flex-col gap-1 text-body">
          Read as
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-field rounded-control border border-(--office-line) bg-transparent px-2 text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11"
          />
        </label>
      </div>
    </OfficeDialog>
  );
}

export function PdfRecognisedReviewDialog({
  reviewing,
  engine,
}: {
  reviewing: PdfRecognisedReviewing;
  engine: WordEngine | null;
}) {
  const { queue, position } = reviewing;
  if (!queue) return null;
  const word = queue[position];
  if (!word)
    return (
      <OfficeDialog
        open
        onClose={reviewing.close}
        title={REVIEW_TITLE}
        primary={{ label: 'Done', onPress: reviewing.close }}
      >
        <p className="pt-1 text-body">{REVIEW_DONE}</p>
      </OfficeDialog>
    );
  // Each word starts with what was read: its own dialog body, drawn afresh.
  return (
    <Word key={position} reviewing={reviewing} engine={engine} word={word} total={queue.length} />
  );
}
