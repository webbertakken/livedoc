// Copy out's guard (docs/specs/013-workspace/copy-out.md "How the editor holds it"): while the session may not copy the
// document out, the keys that would (⌘P, ⌘S) do nothing and the document's copy and cut events are stopped; a field of
// the person's own (a comment, the find box) still copies. Pure decisions here; useCopyOutGuard holds them.

/** The page's mark while copying out is off: the browser's print shows one line in place of the document. */
export const COPY_OUT_OFF_ATTRIBUTE = 'data-copy-out';

type KeyLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>;

/** ⌘P or ⌘S (Ctrl elsewhere): print or save the page, held while copying out is off. */
export function isCopyOutKey(e: KeyLike): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;
  const key = e.key.toLowerCase();
  return key === 'p' || key === 's';
}

/** A field of the person's own: what they typed there is theirs to copy. */
export function isOwnField(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}
