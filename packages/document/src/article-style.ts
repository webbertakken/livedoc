// An article's style resolved to the values its writing is drawn with
// (docs/specs/034-text-documents/migration.md "Pages mode removed", "Type"): every field's default, and
// the looks an article can start from. Pure; the editor turns the result into CSS variables and
// the exports read the same numbers.
import type {
  ArticleLineSpacing,
  ArticleLookId,
  ArticleMargins,
  ArticleParagraphSpacing,
  ArticleRules,
  ArticleStyle,
  ArticleTextSize,
} from './article-flow';

export const ARTICLE_TEXT_SIZE_PX: Readonly<Record<ArticleTextSize, number>> = {
  small: 14,
  normal: 16,
  large: 18,
};
export const ARTICLE_LINE_HEIGHT: Readonly<Record<ArticleLineSpacing, number>> = {
  single: 1.3,
  onehalf: 1.5,
  double: 2,
};
// Space after a body paragraph, in lines.
export const ARTICLE_PARAGRAPH_SPACE: Readonly<Record<ArticleParagraphSpacing, number>> = {
  none: 0,
  normal: 0.75,
  wide: 1.5,
};
const ARTICLE_MARGIN_PX: Readonly<Record<ArticleMargins, number>> = {
  narrow: 48,
  normal: 96,
  wide: 144,
};

type ResolvedArticleStyle = {
  headingFont: string;
  bodyFont: string;
  // Null: the tab theme's accent.
  accent: string | null;
  accentHeadings: boolean;
  textSize: ArticleTextSize;
  lineSpacing: ArticleLineSpacing;
  paragraphSpacing: ArticleParagraphSpacing;
  rules: ArticleRules;
  margins: ArticleMargins;
  pageNumbers: boolean;
};

type LookFields = Omit<ResolvedArticleStyle, 'accent' | 'margins' | 'pageNumbers'> & {
  // Whether the look rules the pages (their Lines pattern, aligned to the text).
  ruled: boolean;
};

// The looks (docs/specs/034-text-documents/migration.md "Pages mode removed"), in the order the Style tab
// shows them. Clean is also what an article with no style reads as.
export const ARTICLE_LOOKS: Readonly<Record<ArticleLookId, { label: string } & LookFields>> = {
  clean: {
    label: 'Clean',
    headingFont: 'inter',
    bodyFont: 'inter',
    accentHeadings: false,
    textSize: 'normal',
    lineSpacing: 'onehalf',
    paragraphSpacing: 'normal',
    rules: 'none',
    ruled: false,
  },
  classic: {
    label: 'Classic',
    headingFont: 'lora',
    bodyFont: 'lora',
    accentHeadings: false,
    textSize: 'normal',
    lineSpacing: 'onehalf',
    paragraphSpacing: 'normal',
    rules: 'title',
    ruled: false,
  },
  report: {
    label: 'Report',
    headingFont: 'poppins',
    bodyFont: 'inter',
    accentHeadings: true,
    textSize: 'normal',
    lineSpacing: 'onehalf',
    paragraphSpacing: 'normal',
    rules: 'headings',
    ruled: false,
  },
  notebook: {
    label: 'Notebook',
    headingFont: 'nunito',
    bodyFont: 'nunito',
    accentHeadings: true,
    textSize: 'normal',
    lineSpacing: 'onehalf',
    paragraphSpacing: 'none',
    rules: 'none',
    ruled: true,
  },
  bold: {
    label: 'Bold',
    headingFont: 'oswald',
    bodyFont: 'inter',
    accentHeadings: true,
    textSize: 'large',
    lineSpacing: 'onehalf',
    paragraphSpacing: 'normal',
    rules: 'headings',
    ruled: false,
  },
};

/** Every field of an article's style: its own, else its look's, else Clean's. */
export function resolveArticleStyle(style: ArticleStyle | undefined): ResolvedArticleStyle {
  // The look it names is the base (an agent's write names a look and sets no field), its own fields over it; Clean
  // when it names none.
  const base = ARTICLE_LOOKS[style?.look ?? 'clean'] ?? ARTICLE_LOOKS.clean;
  return {
    headingFont: style?.headingFont ?? base.headingFont,
    bodyFont: style?.bodyFont ?? base.bodyFont,
    accent: style?.accent ?? null,
    accentHeadings: style?.accentHeadings ?? base.accentHeadings,
    textSize: style?.textSize ?? base.textSize,
    lineSpacing: style?.lineSpacing ?? base.lineSpacing,
    paragraphSpacing: style?.paragraphSpacing ?? base.paragraphSpacing,
    rules: style?.rules ?? base.rules,
    margins: style?.margins ?? 'normal',
    pageNumbers: style?.pageNumbers ?? false,
  };
}

/** An article's page margin, in canvas px. */
export function articleMarginPx(style: ArticleStyle | undefined): number {
  return ARTICLE_MARGIN_PX[resolveArticleStyle(style).margins];
}
