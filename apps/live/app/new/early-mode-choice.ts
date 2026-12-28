// A mode chosen before the wizard hydrates (docs/specs/007-editor/new-document-route.md "A choice before hydration").
// `/new` is a static export, so its mode cards are on screen before React attaches their handlers, and a click in that
// gap used to do nothing (#238). The inline script below runs as the HTML parses: until the wizard mounts, it takes a
// click on a mode card (capture on window, ahead of React's root listener, so the card never also sees it), remembers
// the mode, and flags the root element so the page shows it is working. The wizard's first layout effect turns the
// script off and replays the click on the remembered mode's card, so the choice is kept and nothing is created twice.

import { TAB_OPENINGS, type TabOpening } from '@livedoc/document';
import { NEW_DOCUMENT_KINDS, type NewDocumentKind } from '@livedoc/templates';

// What a card may name: an opening or a document kind (the wizard's step shows both).
const CHOICES: readonly string[] = [...TAB_OPENINGS, ...NEW_DOCUMENT_KINDS];

// The window property the script and the wizard share: undefined before the script runs, null while it listens with
// nothing chosen, a mode once one was chosen, and false once the wizard took over.
const EARLY_MODE_KEY = '__lvdEarlyMode';
// The root element's flag while a chosen mode waits for the wizard.
export const EARLY_MODE_ATTRIBUTE = 'data-early-mode';

type EarlyWindow = { [EARLY_MODE_KEY]?: string | null | false };

export const EARLY_MODE_SCRIPT =
  '(function(){var w=window;if(w.' +
  EARLY_MODE_KEY +
  '!==undefined)return;w.' +
  EARLY_MODE_KEY +
  "=null;w.addEventListener('click',function(e){if(w." +
  EARLY_MODE_KEY +
  "===false)return;var t=e.target,c=t&&t.closest?t.closest('[data-new-mode]'):null;if(!c)return;" +
  'e.preventDefault();e.stopPropagation();w.' +
  EARLY_MODE_KEY +
  "=c.getAttribute('data-new-mode');document.documentElement.setAttribute('" +
  EARLY_MODE_ATTRIBUTE +
  "','')},true)})();";

// While a choice waits: the page says it is working.
export const EARLY_MODE_STYLE = `html[${EARLY_MODE_ATTRIBUTE}],html[${EARLY_MODE_ATTRIBUTE}] *{cursor:progress}`;

/** Turns the script off and answers the mode chosen before hydration, once; null when none was. */
export function takeEarlyModeChoice(): TabOpening | NewDocumentKind | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as EarlyWindow;
  const chosen = w[EARLY_MODE_KEY];
  w[EARLY_MODE_KEY] = false;
  document.documentElement.removeAttribute(EARLY_MODE_ATTRIBUTE);
  return typeof chosen === 'string' && CHOICES.includes(chosen)
    ? (chosen as TabOpening | NewDocumentKind)
    : null;
}

/** Clicks the card of the mode chosen before hydration, now that React handles it. Once. */
export function replayEarlyModeChoice(): void {
  const chosen = takeEarlyModeChoice();
  if (!chosen) return;
  const card = document.querySelector<HTMLElement>(`[data-new-mode="${chosen}"]`);
  if (!card) console.warn('[new-document] no card for the mode chosen before hydration', chosen);
  card?.click();
}
