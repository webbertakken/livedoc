'use client';

// A kind's template gallery as a page (`/new?gallery=<kind>`): under the heading "Template gallery", the kind's blank
// card, then the gallery's sections, each card a template's picture and its name, as Google's galleries are
// (docs/specs/034-text-documents/starting-and-finding.md "Where the gallery shows", docs/specs/029-sheets/templates.md
// "Where they show").
import type { ReactNode } from 'react';
import { lucidePlus } from '@livedoc/icons/lucide';
import { lucideGlyph } from '@livedoc/ui';

const PlusIcon = lucideGlyph(lucidePlus, 40);

const CARD =
  'group block w-full rounded-menu text-left outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait dark:focus-visible:outline-brand-400';
const PAGE =
  'block overflow-hidden rounded-control border border-slate-200 shadow-sm transition group-hover:border-brand-400 dark:border-slate-700 dark:group-hover:border-brand-400';
const GRID = 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5';

export type GallerySection = {
  readonly id: string;
  readonly name: string;
  readonly templates: readonly {
    readonly id: string;
    readonly name: string;
    readonly picture: ReactNode;
  }[];
};

export function TemplateGalleryPage({
  kind,
  busy,
  start,
  blank,
  aspect,
  sections,
  onChoose,
}: {
  /** Names the page's headings' ids. */
  kind: string;
  busy: boolean;
  /** The blank's heading: "Start a new document". */
  start: string;
  /** The blank's card: "Blank document". */
  blank: string;
  /** The blank card's shape, the kind's page (`aspect-[17/22]`). */
  aspect: string;
  sections: readonly GallerySection[];
  onChoose: (choice: string) => void;
}) {
  return (
    // A solid ground over the wizard's animated backdrop: the pages are the picture here.
    <div className="absolute inset-0 z-10 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-6">
        <h1 className="text-page-title text-slate-900 dark:text-slate-100">Template gallery</h1>
        <section aria-labelledby={`${kind}-gallery-start`} className="mt-6">
          <h2 id={`${kind}-gallery-start`} className="text-body text-slate-700 dark:text-slate-200">
            {start}
          </h2>
          <ul className={`mt-3 ${GRID}`}>
            <li>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChoose('blank')}
                className={CARD}
              >
                <span className={PAGE}>
                  <span
                    aria-hidden
                    className={`flex ${aspect} w-full items-center justify-center bg-white text-brand-700 dark:bg-[#1e1f20] dark:text-brand-400`}
                  >
                    <PlusIcon />
                  </span>
                </span>
                <span className="block pt-2 text-supporting text-slate-700 dark:text-slate-200">
                  {blank}
                </span>
              </button>
            </li>
          </ul>
        </section>
        {sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`${kind}-gallery-${section.id}`}
            className="mt-10"
          >
            <h2
              id={`${kind}-gallery-${section.id}`}
              className="text-body text-slate-700 dark:text-slate-200"
            >
              {section.name}
            </h2>
            <ul className={`mt-3 ${GRID}`}>
              {section.templates.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onChoose(template.id)}
                    className={CARD}
                  >
                    <span className={PAGE}>{template.picture}</span>
                    <span className="block pt-2 text-supporting text-slate-700 dark:text-slate-200">
                      {template.name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
