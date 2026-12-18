'use client';

// Format > Arrange on the marks selected (docs/specs/035-pdf-documents/marks.md "Changing a mark": Arrange): Bring to
// front, Bring forward, Send backward and Send to back give each the rank its step puts it at among its page's marks,
// several moved as one, each dimmed where they already stand there, each one step of undo. An Editor's step takes
// the file's own marks it passes as LiveDoc's in the same step; a Participant's orders their own among the marks
// LiveDoc draws. A locked mark refuses the step whole, as any change.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { MarkOrder, PdfChange, type Mark, type ObjectOrderStep } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  changeableOnPage,
  type PdfChangeableByPage,
  type PdfChangeableStore,
} from './pdf-changeable-marks';
import { adopting, changeAsOne } from './pdf-mark-change';
import { ARRANGE_ITEMS } from './usePdfObjectOrder';
import type { PdfMarksChosen } from './usePdfMarkSelection';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'pages' | 'binding' | 'undo'>;

const NO_MARKS: PdfChangeableByPage = new Map();
const neverChanges = () => () => {};
const noMarks = () => NO_MARKS;

/** A page's marks as the order reckons them: those LiveDoc draws, and the file's own it still draws, as listed. */
function pageMarks(byPage: PdfChangeableByPage, page: Ready['pages'][number]['name']) {
  const { marks, fileOwn } = changeableOnPage(byPage, page);
  return {
    live: marks.filter((mark) => !fileOwn.has(mark.id)),
    file: marks.filter((mark) => fileOwn.has(mark.id)),
  };
}

export function usePdfMarkOrder({
  ready,
  marks,
  chosen,
  marking,
  takesFileMarks,
  focusPages,
}: {
  ready: Ready | null;
  marks: PdfChangeableStore | null;
  // The marks selected, of the marks this session may change.
  chosen: PdfMarksChosen | null;
  // Whether marks may be changed now: Reviewing, for a session that reviews.
  marking: boolean;
  // Whether a step may take the file's own marks as LiveDoc's: an Editor's may, a Participant's not.
  takesFileMarks: boolean;
  focusPages: () => void;
}): OfficeActions {
  const read = marks?.get ?? noMarks;
  const byPage = useSyncExternalStore(marks?.subscribe ?? neverChanges, read, read);

  const arrange = useCallback(
    (step: ObjectOrderStep, page: Ready['pages'][number], ids: readonly string[]) => {
      if (!ready) return;
      const { live, file } = pageMarks(byPage, page.name);
      const done = MarkOrder.arrange(live, takesFileMarks ? file : [], ids, step);
      if (!done) return;
      const { doc } = ready.binding;
      const fileById = new Map(file.map((mark): [string, Mark] => [mark.id, mark]));
      const changes = [
        ...done.taken.flatMap((id) => adopting(doc, fileById.get(id)!)),
        ...[...done.orders].map(([id, order]): PdfChange => ({
          root: 'marks',
          id,
          set: { order },
          unset: [],
        })),
      ];
      const made = ready.undo.step({ page: page.name }, () => changeAsOne(doc, changes));
      if (!made) return;
      debugLog(`[pdf] marks-arranged count=${ids.length} step=${step} taken=${done.taken.length}`);
      track('Pdf', 'Changed', 'Mark.Arranged');
      focusPages();
    },
    [ready, byPage, takesFileMarks, focusPages],
  );

  return useMemo((): OfficeActions => {
    const page = chosen && ready ? ready.pages[chosen.page] : undefined;
    if (!marking || !chosen || !page) return {};
    const { live, file } = pageMarks(byPage, page.name);
    return Object.fromEntries(
      Object.entries(ARRANGE_ITEMS).map(([item, step]) => [
        item,
        {
          run: () => arrange(step, page, chosen.ids),
          disabled: MarkOrder.arrange(live, takesFileMarks ? file : [], chosen.ids, step) === null,
        },
      ]),
    );
  }, [marking, chosen, ready, byPage, takesFileMarks, arrange]);
}
