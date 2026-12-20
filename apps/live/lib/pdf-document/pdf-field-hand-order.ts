// A page's tab order by hand (docs/specs/035-pdf-documents/building-fields.md "Tab order and calculation order": By
// hand): a field's places on a page moved before those of the field above it, or after those of the field below; the
// fields taken in the order of their first places, each field's places kept together in their own order. Pure.
import { FieldTabOrder } from '@livedoc/pdf-documents';

/** Which way a field moves in its page's order. */
export type HandMove = 'up' | 'down';

/** The page's fields by name, in the order of their first places, each with its places' keys. */
function fieldsOf(places: readonly { readonly name: string }[]): [string, string[]][] {
  const keys = FieldTabOrder.keys(places);
  const fields = new Map<string, string[]>();
  places.forEach(({ name }, at) => {
    const held = fields.get(name);
    if (held) held.push(keys[at]!);
    else fields.set(name, [keys[at]!]);
  });
  return [...fields];
}

/** Whether `name`'s places on the page, read in its order now, may move `way`. */
export function canMoveByHand(
  places: readonly { readonly name: string }[],
  name: string,
  way: HandMove,
): boolean {
  const fields = fieldsOf(places);
  const at = fields.findIndex(([each]) => each === name);
  return at >= 0 && (way === 'up' ? at > 0 : at < fields.length - 1);
}

/** The page's order by hand with `name`'s places moved `way`; null where they cannot move. */
export function movedByHand(
  places: readonly { readonly name: string }[],
  name: string,
  way: HandMove,
): string[] | null {
  if (!canMoveByHand(places, name, way)) return null;
  const fields = fieldsOf(places);
  const at = fields.findIndex(([each]) => each === name);
  const other = way === 'up' ? at - 1 : at + 1;
  [fields[at], fields[other]] = [fields[other]!, fields[at]!];
  return fields.flatMap(([, keys]) => keys);
}
