// Copying append guard (docs/specs/003-system-architecture/linting.md, `livedoc/no-copying-append`): a list in a Map
// grown as `m.set(k, [...(m.get(k) ?? []), x])` copies the whole list on every add, so n adds cost n²/2 copies.
// A spreadsheet's 200,000 cells grouped that way took 102 s to load. Push onto the list the Map holds instead.

export const COPYING_APPEND = {
  selector:
    "CallExpression[callee.property.name='set'] > ArrayExpression > SpreadElement > LogicalExpression > CallExpression[callee.property.name='get']",
  message:
    'Growing a list in a Map by copying it costs n²/2 copies over n adds: push onto the list the Map holds (`const list = m.get(k); if (list) list.push(x); else m.set(k, [x]);`).',
};
