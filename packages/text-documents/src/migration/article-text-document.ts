// An article as a text document (docs/specs/034-text-documents/migration.md "Articles"): the Pages migration's one map,
// born in ODF. Each block becomes one paragraph, in order: paragraph styles to Normal text, Title, Subtitle, Heading 1
// to 3 and a Quote style; lists to lists (to-do to a checklist), consecutive items of one kind one list; code to the
// Code style, its lines kept; a divider to a horizontal line; a page break to the next paragraph's page break (an empty
// paragraph where nothing follows it). Runs keep their marks, colours and links, a link with a text document's link look. The article's style becomes the
// document's: fonts, text size, line and paragraph spacing, the accent on headings, rules under the title or headings,
// margins and page numbers. A zone or a margin note is refused by name (director, 2026-11-29: production holds none).
// Pure.
import {
  ARTICLE_LINE_HEIGHT,
  ARTICLE_PARAGRAPH_SPACE,
  ARTICLE_TEXT_SIZE_PX,
  FONTS,
  articleMarginPx,
  isSafeArticleHref,
  resolveArticleStyle,
  type ArticleAlign,
  type ArticleBlock,
  type ArticleFlow,
  type ArticleListKind,
  type ArticleParagraphStyle,
  type ArticleRun,
} from '@livedoc/document';
import { Paragraph as Paragraphs, type Block, type Paragraph, type Run } from '../model/blocks';
import { CODE_BLOCK_FONT, CodeBlocks } from '../model/code-blocks';
import { HORIZONTAL_LINE } from '../model/horizontal-line';
import { LINK_COLOUR } from '../model/link-look';
import type { ListDefinition } from '../model/lists';
import { ListPresets } from '../model/list-presets';
import type { BorderLine, ParagraphProps, TextProps } from '../model/props';
import { Styles, type Style, type StyleRole } from '../model/styles';
import { TextDocument, type TextDocumentFormat } from '../model/text-document';
import { readLiveDocument } from '../live/live-read';
import { TextDocumentState } from '../text-document-state';

/** Why an article is not migrated: a zone, or a margin note (each named, nothing of its document changed). */
export type ArticleRefusal = 'zones' | 'notes';

export type ArticleTextDocument =
  | { readonly ok: true; readonly document: TextDocument }
  | { readonly ok: false; readonly check: ArticleRefusal };

/** What the migration compares on both sides: each paragraph's text in order, and the page breaks. */
export type ArticleWritingDigest = {
  readonly paragraphs: readonly string[];
  readonly pageBreaks: number;
};

// Canvas px to points: an article is drawn at 96 px an inch.
const PT = 0.75;
// The heading sizes and weights an article is drawn with, as shares of its body text (article-layout-estimate.ts).
const SCALE: Record<Exclude<ArticleParagraphStyle, 'body'>, number> = {
  title: 36 / 16,
  subtitle: 20 / 16,
  h1: 28 / 16,
  h2: 22 / 16,
  h3: 18 / 16,
  quote: 18 / 16,
};
const ROLE: Record<Exclude<ArticleParagraphStyle, 'quote'>, StyleRole> = {
  body: 'normal',
  title: 'title',
  subtitle: 'subtitle',
  h1: 'heading1',
  h2: 'heading2',
  h3: 'heading3',
};
const ALIGN: Record<ArticleAlign, ParagraphProps['align']> = {
  left: 'start',
  center: 'center',
  right: 'end',
  justify: 'justify',
};
const PRESET: Record<ArticleListKind, string> = {
  bullet: 'bulleted',
  numbered: 'numbered',
  todo: 'checklist-plain',
};
// A subtitle's grey, and the ink a rule takes without an accent on the headings.
const MUTED = '#5f6368';
const INK = '#202124';
const LIST_LEVEL_MAX = 8;
/** The Quote style's id and name. */
export const QUOTE_STYLE = 'Quote';

const fontName = (id: string): string => FONTS.find((f) => f.id === id)?.label ?? id;

function refusalOf(flow: ArticleFlow): ArticleRefusal | null {
  if (flow.blocks.some((b) => b.type === 'zone')) return 'zones';
  const noted = flow.blocks.some((b) => 'runs' in b && b.runs.some((r) => r.note !== undefined));
  return noted ? 'notes' : null;
}

function runOf(r: ArticleRun): Run {
  const props: TextProps = {
    ...(r.b ? { bold: true } : {}),
    ...(r.i ? { italic: true } : {}),
    ...(r.u ? { underline: true } : {}),
    ...(r.s ? { strike: true } : {}),
    ...(r.sup ? { vertical: 'super' as const } : r.sub ? { vertical: 'sub' as const } : {}),
    ...(r.code ? { font: CODE_BLOCK_FONT } : {}),
    ...(r.color ? { color: r.color } : {}),
    ...(r.hl ? { highlight: r.hl } : {}),
  };
  const link = r.href && isSafeArticleHref(r.href) ? r.href.trim() : undefined;
  if (!link) return { type: 'run', text: r.text, props };
  // A link keeps the look a text document's links have: its own colour where it had one, underlined.
  return {
    type: 'run',
    text: r.text,
    props: { color: LINK_COLOUR, ...props, underline: true },
    link,
  };
}

const runsOf = (runs: readonly ArticleRun[]): Run[] =>
  runs.filter((r) => r.text.length > 0).map(runOf);

/** Each list run of the article: consecutive list blocks of one kind share a list. */
function listIds(blocks: readonly ArticleBlock[]): Map<ArticleBlock, string> {
  const ids = new Map<ArticleBlock, string>();
  let current = null as { kind: ArticleListKind; id: string } | null;
  let n = 0;
  for (const b of blocks) {
    if (b.type !== 'list') {
      if (b.type !== 'pageBreak') current = null;
      continue;
    }
    if (current?.kind !== b.list) current = { kind: b.list, id: `list-${++n}` };
    ids.set(b, current.id);
  }
  return ids;
}

export function articleTextDocument(
  flow: ArticleFlow,
  // `accent`: the article's tab theme's, for an article that sets none.
  options: { readonly title: string; readonly accent: string },
): ArticleTextDocument {
  const refused = refusalOf(flow);
  if (refused) return { ok: false, check: refused };
  const style = resolveArticleStyle(flow.style);
  // The article's own accent, else its tab theme's.
  const accent = style.accent ?? options.accent;
  const bodyPt = ARTICLE_TEXT_SIZE_PX[style.textSize] * PT;
  const lineHeight = ARTICLE_LINE_HEIGHT[style.lineSpacing];
  const spaceAfter = round(ARTICLE_PARAGRAPH_SPACE[style.paragraphSpacing] * bodyPt * lineHeight);
  const headingColour = style.accentHeadings ? accent : undefined;
  const rule: BorderLine = {
    width: 0.75,
    dash: 'solid',
    color: style.accentHeadings ? accent : INK,
    space: 2,
  };
  const ruled = (s: ArticleParagraphStyle) =>
    (style.rules === 'title' && s === 'title') ||
    (style.rules === 'headings' && (s === 'title' || s === 'h1' || s === 'h2' || s === 'h3'));

  const builtIn = Styles.builtIn('odf');
  const roleId = (role: StyleRole) => Styles.idOfRole(builtIn, role)!;
  const code = CodeBlocks.style('odf', null, builtIn);
  const quote: Style = {
    id: QUOTE_STYLE,
    name: QUOTE_STYLE,
    family: 'paragraph',
    parent: roleId('normal'),
    paragraph: {
      indentStart: 12,
      spaceBefore: round(0.5 * bodyPt),
      spaceAfter: round(0.75 * bodyPt),
      borders: { left: { width: 2, dash: 'solid', color: accent, space: 8 } },
    },
    text: { italic: true, size: round(bodyPt * SCALE.quote) },
  };
  const heading = (s: Exclude<ArticleParagraphStyle, 'body' | 'quote'>): Style => {
    const own = builtIn.find((x) => x.id === roleId(ROLE[s]))!;
    const isHeading = s !== 'subtitle';
    return {
      ...own,
      paragraph: { ...own.paragraph, ...(ruled(s) ? { borders: { bottom: rule } } : {}) },
      text: {
        ...own.text,
        font: fontName(isHeading ? style.headingFont : style.bodyFont),
        size: round(bodyPt * SCALE[s]),
        ...(isHeading ? { bold: true } : {}),
        ...(s === 'subtitle' ? { color: MUTED } : headingColour ? { color: headingColour } : {}),
      },
    };
  };
  const restyled: Record<string, Style> = {};
  for (const s of ['title', 'subtitle', 'h1', 'h2', 'h3'] as const) {
    const st = heading(s);
    restyled[st.id] = st;
  }
  const styles = [...builtIn.map((s) => restyled[s.id] ?? s), code, quote];

  const lists: Record<string, ListDefinition> = {};
  const ids = listIds(flow.blocks);
  const body: Block[] = [];
  let breakNext = false;
  const push = (p: Paragraph) => {
    body.push(breakNext ? { ...p, props: { ...p.props, pageBreakBefore: true } } : p);
    breakNext = false;
  };
  for (const b of flow.blocks) {
    if (b.type === 'pageBreak') {
      if (breakNext) push(Paragraphs.of('', roleId('normal')));
      breakNext = true;
      continue;
    }
    if (b.type === 'divider') {
      push({
        ...Paragraphs.of('', roleId('normal')),
        props: { borders: { bottom: HORIZONTAL_LINE } },
      });
      continue;
    }
    if (b.type === 'code') {
      push(Paragraphs.of(b.text, code.id));
      continue;
    }
    if (b.type === 'zone') continue;
    const props: ParagraphProps = b.align && b.align !== 'left' ? { align: ALIGN[b.align] } : {};
    if (b.type === 'list') {
      const id = ids.get(b)!;
      const look = ListPresets.byId(PRESET[b.list])!;
      lists[id] ??= look.list;
      push({
        type: 'paragraph',
        style: roleId('normal'),
        props,
        inlines: runsOf(b.runs),
        list: {
          id,
          level: Math.min(Math.max(0, Math.trunc(b.level ?? 0)), LIST_LEVEL_MAX),
          ...(b.list === 'todo' ? { checked: b.checked === true } : {}),
        },
      });
      continue;
    }
    const kind = b.style ?? 'body';
    const styleId = kind === 'quote' ? QUOTE_STYLE : roleId(ROLE[kind]);
    push({ type: 'paragraph', style: styleId, props, inlines: runsOf(b.runs) });
  }
  if (breakNext) push(Paragraphs.of('', roleId('normal')));
  if (body.length === 0) body.push(Paragraphs.of('', roleId('normal')));

  const blank = TextDocument.blank({ format: 'odf', paper: 'letter', title: options.title });
  const margin = round(articleMarginPx(flow.style) * PT);
  const footer = style.pageNumbers
    ? {
        footer: {
          default: {
            blocks: [
              {
                type: 'paragraph' as const,
                style: roleId('normal'),
                props: { align: 'center' as const },
                inlines: [
                  { type: 'field' as const, field: 'page-number' as const, text: '1', props: {} },
                ],
              },
            ],
          },
        },
      }
    : {};
  const defaults = Styles.defaults();
  return {
    ok: true,
    document: {
      ...blank,
      defaults: {
        paragraph: {
          ...defaults.paragraph,
          lineHeight: { rule: 'multiple', value: lineHeight },
          spaceAfter,
        },
        text: { ...defaults.text, font: fontName(style.bodyFont), size: round(bodyPt) },
      },
      styles,
      lists,
      section: {
        ...blank.section,
        setup: {
          ...blank.section.setup,
          margins: {
            ...blank.section.setup.margins,
            top: margin,
            bottom: margin,
            left: margin,
            right: margin,
          },
        },
        ...(style.pageNumbers ? { headers: footer } : {}),
      },
      body,
    },
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

const runsText = (runs: readonly ArticleRun[]) => runs.map((r) => r.text).join('');

/** What an article's text document must hold: one paragraph a block (a page break marks the next), each its text. */
export function articleWritingDigest(flow: ArticleFlow): ArticleWritingDigest {
  const paragraphs: string[] = [];
  let pageBreaks = 0;
  let pending = false;
  for (const b of flow.blocks) {
    if (b.type === 'pageBreak') {
      pageBreaks += 1;
      if (pending) paragraphs.push('');
      pending = true;
      continue;
    }
    pending = false;
    if (b.type === 'zone') continue;
    paragraphs.push(b.type === 'code' ? b.text : b.type === 'divider' ? '' : runsText(b.runs));
  }
  if (pending) paragraphs.push('');
  if (paragraphs.length === 0) paragraphs.push('');
  return { paragraphs, pageBreaks };
}

/** The same digest read from a text document: its body's paragraphs' texts, and how many start a page. */
export function textDocumentWritingDigest(document: TextDocument): ArticleWritingDigest {
  const paragraphs = document.body.filter((b): b is Paragraph => b.type === 'paragraph');
  return {
    paragraphs: paragraphs.map(Paragraphs.text),
    pageBreaks: paragraphs.filter((p) => p.props.pageBreakBefore === true).length,
  };
}

/** Whether two digests agree: the migration's check, paragraph by paragraph. */
export function sameWriting(a: ArticleWritingDigest, b: ArticleWritingDigest): boolean {
  return (
    a.pageBreaks === b.pageBreaks &&
    a.paragraphs.length === b.paragraphs.length &&
    a.paragraphs.every((text, i) => text === b.paragraphs[i])
  );
}

/** The digest of a text document tab as its room stores it: its live state's updates, read into the model. */
export function liveWritingDigest(
  updates: readonly Uint8Array[],
  format: TextDocumentFormat,
): ArticleWritingDigest {
  return textDocumentWritingDigest(
    readLiveDocument(TextDocumentState.loadStanding(updates), format),
  );
}
