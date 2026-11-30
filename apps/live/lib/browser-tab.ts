// A new browser tab, opened at a press so no pop-up blocker stops it, then pointed at what the press made
// (034-text-documents/files-and-print.md "Make a copy"; 029-sheets/settings.md "Create a New Form", D583).

/** A blank browser tab cut from this page, or null when the browser blocked it. */
export function openBlankTab(): Window | null {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  return tab;
}
