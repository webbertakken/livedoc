// A selection dragged together shows its count, "3 documents", in place of the one row's picture
// (docs/specs/013-workspace/explorer-selection.md "Acting on the selection"). The browser snapshots the drag image
// as the drag starts, so the pill only lives until the next task.
import { documentCount } from '@/lib/document-toast-copy';

const PILL =
  'fixed top-0 -left-[9999px] rounded-control bg-brand-700 px-3 py-1.5 text-body font-medium text-white shadow-lg';

export function showSelectionDragImage(dataTransfer: DataTransfer, count: number): void {
  if (typeof dataTransfer.setDragImage !== 'function') return;
  const pill = document.createElement('div');
  pill.className = PILL;
  pill.textContent = documentCount(count);
  pill.setAttribute('aria-hidden', 'true');
  document.body.append(pill);
  dataTransfer.setDragImage(pill, 0, 0);
  setTimeout(() => pill.remove(), 0);
}
