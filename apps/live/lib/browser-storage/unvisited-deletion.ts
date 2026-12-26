// Whether this browser deletes what a site keeps once the site goes unvisited (docs/specs/006-document/offline-mode.md
// "What WebKit deletes"). WebKit does, after seven days of use: Safari, and every browser on an iPhone or iPad. Not in
// a web app on the Home Screen or in the Dock, nor where it granted this site persistent storage, which it does for
// the sites it leaves alone and no others.
import { createListeners } from '@/lib/listeners';

/** The browser that deletes, as a sentence begins with it. */
export type DeletingBrowser = 'Safari' | 'This browser';

// Every WebKit says its own version, and every Chromium 537.36, the one it left WebKit at.
const WEBKIT = /AppleWebKit\/(?!537\.36\b)/;
// Other browsers and in-app views put a name of their own in, or leave Safari's out.
const SAFARI = /(Macintosh|iPhone|iPad|iPod).*Version\/[\d.]+ (Mobile\/\w+ )?Safari\//;

export function webKitBrowser(userAgent: string): DeletingBrowser | null {
  if (!WEBKIT.test(userAgent)) return null;
  return SAFARI.test(userAgent) ? 'Safari' : 'This browser';
}

const listeners = createListeners();
let storageKept = false;

function installed(): boolean {
  return (
    (navigator as { standalone?: boolean }).standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

/** The browser that deletes this site's storage unvisited, null where it stays. */
export function deletingBrowser(): DeletingBrowser | null {
  if (typeof window === 'undefined' || storageKept) return null;
  const browser = webKitBrowser(navigator.userAgent);
  return browser && !installed() ? browser : null;
}

let reviewed = false;
export function subscribeDeletingBrowser(onChange: () => void): () => void {
  if (!reviewed) reviewUnvisitedDeletion();
  return listeners.subscribe(onChange);
}

/** Reads again whether the storage is persistent: on the first look, and after the browser agreed to keep it. */
export function reviewUnvisitedDeletion(): void {
  reviewed = true;
  if (typeof navigator === 'undefined' || !webKitBrowser(navigator.userAgent)) return;
  void Promise.resolve(navigator.storage?.persisted?.())
    .catch(() => false)
    .then((kept) => {
      if (storageKept === Boolean(kept)) return;
      storageKept = Boolean(kept);
      listeners.notify();
    });
}
