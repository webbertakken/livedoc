// The language a text box's words are checked in (docs/specs/035-pdf-documents/editing-text.md "Typing": the language
// the file gives): that of the tagged element drawing its first fragment, its own or its nearest ancestor's, else the
// file's own. Pure: text and numbers only.
import type { TagElement } from './page-tags';
import type { TextBox } from './text-boxes';

// A language tag as BCP 47 shapes one: a 2 to 8 letter language, then subtags of 1 to 8 letters or digits.
const LANGUAGE = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;

export const TextBoxLanguage = {
  /** The tag as a language a page may be checked in, or undefined where it is none. */
  tag: (value: string | null | undefined): string | undefined => {
    const trimmed = value?.trim() ?? '';
    return LANGUAGE.test(trimmed) ? trimmed : undefined;
  },

  /** Each marked content's language, by its id: its element's own, or its nearest ancestor's. */
  marked: (elements: readonly TagElement[]): Map<number, string> => {
    const out = new Map<number, string>();
    const visit = (element: TagElement, inherited: string | undefined) => {
      const lang = TextBoxLanguage.tag(element.lang) ?? inherited;
      for (const kid of element.kids) {
        if (typeof kid === 'number') {
          if (lang) out.set(kid, lang);
        } else visit(kid, lang);
      }
    };
    for (const element of elements) visit(element, undefined);
    return out;
  },

  /**
   * The boxes each given its language: its first fragment's marked content's, by `mcidOf` its id, else the file's.
   * A box with none is as it was.
   */
  given: (
    boxes: readonly TextBox[],
    mcidOf: (fragment: number) => number | undefined,
    marked: ReadonlyMap<number, string>,
    file: string | undefined,
  ): TextBox[] =>
    boxes.map((box) => {
      const first = box.fragments[0];
      const mcid = first === undefined ? undefined : mcidOf(first);
      const lang = (mcid === undefined ? undefined : marked.get(mcid)) ?? file;
      return lang ? { ...box, lang } : box;
    }),
} as const;
