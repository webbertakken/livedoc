// The pages drawn in two layers (docs/specs/034-text-documents/page-layout.md "Laying out", "Drawn in two layers").
// Under the writing, TextDocumentPaper: one sheet of the page's paper, colour and shadow per page, each at its
// section's size, centred one under another a gap apart, the watermark (page-layout.md "Watermark") centred on it;
// unlaid out (pageless, a phone) one sheet fills the whole frame. Over the writing, TextDocumentSheets: each page's
// box, on no paper of its own, holding its header and footer in its margins (page-layout.md "Headers and footers"),
// an empty one not at all, its lines between columns (page-layout.md "Columns", a thin line in the writing's ink) and
// its line numbers in its left margin (page-layout.md "Line numbers"), so the page's edge a block breaks across never
// hides them; the headers' and footers' sources lie hidden beside them, footnotes' too (drawn over the writing by
// TextDocumentPageNotes). Drawn only: never read, never focused, never in the way of a press.
import { useId, type ReactNode } from 'react';
import { type HeaderFooterKind, PAGE_GAP_PX } from '@livedoc/text-documents';
import type { PageGeometry } from '@/lib/text-document/pagination/pagination-draw';
import type { PageStory } from '@/lib/text-document/pagination/pagination-headers';
import type { WatermarkLook } from '@/lib/text-document/text-document-watermark';
import { STORY_KEY_ATTRIBUTE } from './useTextDocumentStories';

export type TextDocumentPaperProps = {
  /** Each page's size in CSS pixels, or null when the writing is not laid onto pages. */
  pages: readonly PageGeometry[] | null;
  /** A shadow under each sheet (none pageless, where the sheet is the ground). */
  shadow: boolean;
  /** The watermark each page draws behind its writing (page-layout.md "Watermark"). */
  watermark?: WatermarkLook | null;
};

export type TextDocumentSheetsProps = {
  /** Each page's size in CSS pixels, or null when the writing is not laid onto pages. */
  pages: readonly PageGeometry[] | null;
  /** The hidden place the headers' and footers' sources lie in, beside the pages' boxes they paint. */
  storyHost?: (element: HTMLDivElement | null) => void;
  /** The header or footer being edited, on which page (page-layout.md "Editing headers and footers"). */
  editing?: { readonly page: number; readonly kind: HeaderFooterKind } | null;
  /** The box the edited one is edited in, above the writing. */
  editingBox?: (element: HTMLDivElement | null) => void;
  /** The bar under the edited header, over the edited footer. */
  editingBar?: ReactNode;
};

/** The frame the pages need: the widest page across, every page and gap down; null before there are pages. */
export function sheetsFrame(
  pages: readonly PageGeometry[] | null,
): { width: number; height: number } | null {
  if (!pages || pages.length === 0) return null;
  return {
    width: Math.max(...pages.map((p) => p.width)),
    height: pages.reduce((sum, p) => sum + p.height, 0) + (pages.length - 1) * PAGE_GAP_PX,
  };
}

/** Each page's top, down the pages. */
export const pageTops = (pages: readonly PageGeometry[]) =>
  pages.map((_, index) =>
    pages.slice(0, index).reduce((sum, above) => sum + above.height + PAGE_GAP_PX, 0),
  );

/** Where each page stands in the frame: its top and its left, centred on the widest. */
const placed = (pages: readonly PageGeometry[], frameWidth: number) => {
  const tops = pageTops(pages);
  return pages.map((page, index) => ({
    top: tops[index]!,
    left: (frameWidth - page.width) / 2,
    width: page.width,
    height: page.height,
  }));
};

/** The pages' paper, under the writing. */
export function TextDocumentPaper({ pages, shadow, watermark = null }: TextDocumentPaperProps) {
  const className = `text-document-sheet absolute ${shadow ? 'shadow-sm' : ''}`;
  const frame = sheetsFrame(pages);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      {!pages || !frame ? (
        <div className={`${className} inset-0`} />
      ) : (
        placed(pages, frame.width).map((box, index) => (
          <div
            key={index}
            data-page-paper={index + 1}
            className={`${className} overflow-hidden`}
            style={box}
          >
            {watermark ? <PageWatermark look={watermark} /> : null}
          </div>
        ))
      )}
    </div>
  );
}

/** Each page's header, footer, lines between columns and line numbers, over the writing. */
export function TextDocumentSheets({
  pages,
  storyHost,
  editing = null,
  editingBox,
  editingBar = null,
}: TextDocumentSheetsProps) {
  const frame = sheetsFrame(pages);
  const tops = pages ? pageTops(pages) : [];
  const edited = editing && pages ? pages[editing.page] : undefined;
  // Where it stands on its page, whether the page has shown it yet or not.
  const editedPlace = edited?.place;
  // A header from its margin down, a footer up from its margin, at the section's left margin and text width; its
  // writing painted in by its source (useTextDocumentStories).
  const story = (kind: HeaderFooterKind, place: PageStory | undefined, page: number) =>
    place && !(editing?.page === page && editing.kind === kind) ? (
      <div
        data-page-story={kind}
        data-story={place.story}
        {...{ [STORY_KEY_ATTRIBUTE]: place.key }}
        // The page's number and the page count its fields show (page-layout.md "Page numbers").
        data-page-number={pages?.[page]?.number}
        data-page-count={pages?.[page]?.count}
        className="absolute"
        style={{
          left: place.left,
          width: place.width,
          ...(kind === 'header' ? { top: place.margin } : { bottom: place.margin }),
        }}
      />
    ) : null;
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {storyHost ? (
          <div ref={storyHost} data-story-sources="" className="invisible absolute top-0 left-0" />
        ) : null}
        {pages && frame
          ? placed(pages, frame.width).map((box, index) => {
              const page = pages[index]!;
              return (
                <div key={index} data-page-sheet={index + 1} className="absolute" style={box}>
                  {(page.rules ?? []).flatMap((rule, r) =>
                    rule.xs.map((x) => (
                      <div
                        key={`${r}:${x}`}
                        data-column-line=""
                        className="absolute w-px bg-current"
                        style={{ left: x, top: rule.top, height: rule.bottom - rule.top }}
                      />
                    )),
                  )}
                  {(page.lines ?? []).map((line, n) => (
                    <div
                      key={n}
                      data-line-number={line.number}
                      className="text-document-line-number absolute flex items-center justify-end"
                      style={{ top: line.top, height: line.height, right: page.width - line.right }}
                    >
                      {line.number}
                    </div>
                  ))}
                  {story('header', page.header, index)}
                  {story('footer', page.footer, index)}
                </div>
              );
            })
          : null}
      </div>
      {edited && editedPlace && editing && frame ? (
        // The edited one, above the writing, a thin line under a header (over a footer) across its page.
        <div
          data-story-editing={editing.kind}
          className={`text-document-story-editing absolute ${editing.kind === 'header' ? 'border-b' : 'border-t'}`}
          style={{
            left: (frame.width - edited.width) / 2,
            width: edited.width,
            paddingLeft: editedPlace.left,
            paddingRight: edited.width - editedPlace.left - editedPlace.width,
            ...(editing.kind === 'header'
              ? { top: tops[editing.page]! + editedPlace.header }
              : {
                  top: tops[editing.page]! + edited.height - editedPlace.footer,
                  transform: 'translateY(-100%)',
                }),
          }}
        >
          <div ref={editingBox} />
          {editingBar}
        </div>
      ) : null}
    </>
  );
}

/**
 * A page's watermark, centred on the sheet and turned about its middle; Auto's words stretched across its box; a
 * picture at its scale, washed out through its colour matrix when faded, the sheet cutting what reaches past it.
 */
function PageWatermark({ look }: { look: WatermarkLook }) {
  const filter = useId();
  if (look.kind === 'image')
    return (
      <svg
        data-watermark="image"
        className="absolute top-1/2 left-1/2 overflow-visible"
        width={look.width}
        height={look.height}
        style={{ transform: 'translate(-50%, -50%)' }}
      >
        {look.matrix ? (
          <filter id={filter} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={look.matrix} />
          </filter>
        ) : null}
        <image
          href={look.url}
          width={look.width}
          height={look.height}
          preserveAspectRatio="none"
          {...(look.matrix ? { filter: `url(#${filter})` } : {})}
        />
      </svg>
    );
  return (
    <svg
      data-watermark={look.text}
      className="absolute top-1/2 left-1/2 overflow-visible"
      width={look.width}
      height={look.height}
      style={{
        transform: `translate(-50%, -50%) rotate(${look.rotate}deg)`,
        opacity: look.opacity,
      }}
    >
      <text
        x={look.width / 2}
        y={look.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fill={look.colour}
        fontFamily={look.family}
        fontSize={look.fontSize}
        fontWeight={look.bold ? 'bold' : 'normal'}
        fontStyle={look.italic ? 'italic' : 'normal'}
        {...(look.fit ? { textLength: look.width, lengthAdjust: 'spacingAndGlyphs' } : {})}
      >
        {look.text}
      </text>
    </svg>
  );
}
