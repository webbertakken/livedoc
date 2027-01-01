import { NON_MARKETING_SEGMENTS } from '@livedoc/api-schema';

// Only the marketing pages opt in to cross-document view transitions (docs/specs/019-marketing/marketing-site.md).
// Leaving for another app (the editor, the help centre, the dashboard), the browser would still start one,
// find the new page declined, and report "Transition was aborted because of invalid state" as an uncaught
// error. This inline script skips the transition as the page swaps to any of them.
//
// A transition that does not run rejects `ready`, whoever skipped it, and nothing else holds that promise: left
// there it is an uncaught error. Both sides of the swap take it. Chromium also rejects one that it skipped before
// the page could have it ("Page already revealed"), which only `unhandledrejection` sees.
//
// Plain ES5 in a string, inlined in the <head> beside the opt-in so it is listening before any link is followed.
export const VIEW_TRANSITION_GUARD_SCRIPT = `(function () {
  var notRun = function (reason) {
    console.debug('[motion] view transition did not run', reason);
  };
  addEventListener('pageswap', function (e) {
    var transition = e.viewTransition;
    var entry = e.activation && e.activation.entry;
    if (!transition) return;
    transition.ready.catch(notRun);
    if (!entry) return;
    var url = new URL(entry.url, location.origin);
    if (url.origin === location.origin && ${JSON.stringify(NON_MARKETING_SEGMENTS)}.indexOf(url.pathname.split('/')[1] || '') < 0) return;
    transition.skipTransition();
    console.debug('[motion] view transition skipped: leaving marketing for ' + url.pathname);
  });
  addEventListener('pagereveal', function (e) {
    if (e.viewTransition) e.viewTransition.ready.catch(notRun);
  });
  addEventListener('unhandledrejection', function (e) {
    var reason = e.reason;
    if (!reason || !/^Transition was aborted because of invalid state/.test(reason.message)) return;
    e.preventDefault();
    notRun(reason);
  });
})();`;
