// File > Language's list (docs/specs/034-text-documents/tools.md "Language"): the ISO 639-1 languages, each named in
// the browser's own language by `Intl.DisplayNames`, those it cannot name left out, sorted by name; and the search.

/** ISO 639-1's languages (default: Google's own list is not published), as BCP 47 tags. */
export const TEXT_DOCUMENT_LANGUAGES: readonly string[] = (
  'aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo ' +
  'es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka ' +
  'kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng ' +
  'nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su ' +
  'sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'
).split(' ');

export type LanguageChoice = { readonly tag: string; readonly name: string };

/** Every language the browser can name in `locale`, sorted by its name there. */
export function languageChoices(locale: string): LanguageChoice[] {
  const names = new Intl.DisplayNames([locale, 'en'], { type: 'language', fallback: 'none' });
  const collator = new Intl.Collator([locale, 'en']);
  return TEXT_DOCUMENT_LANGUAGES.flatMap((tag) => {
    const name = names.of(tag);
    return name ? [{ tag, name }] : [];
  }).sort((a, b) => collator.compare(a.name, b.name));
}

/** The name of a document's language as `locale` says it; its tag where the browser cannot name it. */
export function languageName(tag: string, locale: string): string {
  try {
    return (
      new Intl.DisplayNames([locale, 'en'], { type: 'language', fallback: 'none' }).of(tag) ?? tag
    );
  } catch {
    return tag;
  }
}

/** The choices whose name or tag holds `query`, case and accents aside. */
export function matchLanguages(
  choices: readonly LanguageChoice[],
  query: string,
): readonly LanguageChoice[] {
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase();
  const wanted = fold(query.trim());
  if (!wanted) return choices;
  return choices.filter((c) => fold(c.name).includes(wanted) || c.tag.startsWith(wanted));
}
