// The words a formatting clash is noted in (docs/specs/027-repositories/native-files.md "A text document", both moved):
// each property by its name and the file's value, so the value can be found and set again by hand: "align center",
// "style "Heading 2"", "bold on at "Hello"", "size 30"; a value the file removed is `none`. Pure.
import { LINK_MARK, TEXT_STYLE_MARK } from '../live/live-names';

/** A value as words: on/off, a number, a name quoted where it is a style's, else its JSON. */
export function valueWords(value: unknown): string {
  if (value === undefined || value === null) return 'none';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  const wrapped = value as { value?: unknown; href?: unknown };
  if ('value' in wrapped && Object.keys(wrapped).length === 1) return valueWords(wrapped.value);
  if (typeof wrapped.href === 'string' && Object.keys(wrapped).length === 1) return wrapped.href;
  return JSON.stringify(value);
}

/** A list place as words: its kind and level (from 1), or none. */
function listWords(value: unknown): string {
  if (!value || typeof value !== 'object') return 'none';
  const { level, draws } = value as { level?: number; draws?: { kind?: string } | null };
  return [draws?.kind, `level ${(level ?? 0) + 1}`].filter(Boolean).join(' ');
}

/** A paragraph property (`style`, `list`, `props.<k>`, `text.<k>`) and the file's value, as meant. */
export function propertyWords(path: string, value: unknown): string {
  if (path === 'style') return value === undefined ? 'style none' : `style "${valueWords(value)}"`;
  if (path === 'list') return `list ${listWords(value)}`;
  const [key, inner] = path.split('.') as [string, string];
  return key === 'text'
    ? `paragraph mark ${inner} ${valueWords(value)}`
    : `${inner} ${valueWords(value)}`;
}

/** A character's mark and the file's value, as meant, at the stretch of text it covers. */
export function markWords(mark: string, value: unknown, stretch: string): string {
  const name = mark === TEXT_STYLE_MARK ? 'character style' : mark === LINK_MARK ? 'link' : mark;
  const words =
    mark === TEXT_STYLE_MARK && typeof value === 'string' ? `"${value}"` : valueWords(value);
  return `${name} ${words} at "${stretch}"`;
}
