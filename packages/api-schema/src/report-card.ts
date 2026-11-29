// What every report's card is made by (docs/specs/016-platform/bug-reports.md "The Bug Tracker board",
// docs/specs/016-platform/abuse-reports.md "The Abuse Reports board"): its card type found by label, case apart, and
// its fields filled by label; a field the type lacks goes into the description under its label. Pure, so a refile
// makes the same card.
import {
  ITEM_DESCRIPTION_MAX,
  ITEM_TITLE_MAX,
  ITEM_UNKNOWN_STRING_MAX,
  type ItemFields,
  type ItemTypeDef,
} from '@livedoc/items';

export const sameLabel = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function findTypeLabelled(
  types: readonly ItemTypeDef[],
  label: string,
): ItemTypeDef | undefined {
  return types.find((t) => sameLabel(t.label, label));
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

// A labelled value the card shows; one without a value is left out.
export type ReportCardPiece = { label: string; value: string | undefined };

export type ReportCardText = {
  title: string;
  // The description's opening, ahead of the pieces the type has no field for.
  description?: string;
  pieces: readonly ReportCardPiece[];
  labels?: string[];
};

export function reportCard(
  text: ReportCardText,
  type: ItemTypeDef,
): { type: string; fields: ItemFields } {
  const fields: ItemFields = { title: cut(text.title, ITEM_TITLE_MAX) };
  if (text.labels) fields['labels'] = text.labels;
  const custom = type.custom ?? [];
  const leftovers: string[] = [];
  for (const { label, value } of text.pieces) {
    if (!value) continue;
    const field = custom.find((f) => sameLabel(f.label, label));
    if (field) fields[field.id] = cut(value, ITEM_UNKNOWN_STRING_MAX);
    else leftovers.push(`${label}:\n${value}`);
  }
  const description = [text.description, ...leftovers].filter(Boolean).join('\n\n');
  if (description) fields['description'] = cut(description, ITEM_DESCRIPTION_MAX);
  return { type: type.id, fields };
}
