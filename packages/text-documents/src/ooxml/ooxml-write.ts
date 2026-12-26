// Writing an OOXML text document (standard-mapping.md): the model into WordprocessingML parts, kept parts and
// relationships back as they were, relationship ids kept and new ones numbered after them. Deterministic.
import {
  colourToOoxml,
  escapeXmlAttribute,
  escapeXmlText,
  keptXmlWithin,
  OOXML_CONTENT_TYPES,
  ooxmlAppXml,
  ooxmlCoreXml,
  RELATIONSHIP_TYPES,
  statisticsOf,
  writeOoxmlPackage,
  type KeptXml,
  type OoxmlPart,
  type Relationship,
} from '@livedoc/office-packages';
import type { Block, Inline, Note, Paragraph, SectionBreak } from '../model/blocks';
import { Notes } from '../model/notes';
import { keptStillHolds, type TextProps } from '../model/props';
import type { Section } from '../model/sections';
import { HeaderPartsWriter } from './ooxml-headers';
import { bringMovedRelationships, RelationshipList, relativeTarget } from './ooxml-relationships';
import { ooxmlMediaPart, ooxmlPictureXml } from './ooxml-pictures';
import { Watermarks } from '../model/watermark';
import { WATERMARK_RELATIONSHIP_ID } from './ooxml-watermark';
import { Pictures, type HeldPictureMedia, type Picture } from '../model/pictures';
import type { Equation } from '../model/equations';
import type { Bookmark } from '../model/bookmarks';
import type { TableOfContents } from '../model/contents';
import { M_NS, ommlXml } from './ooxml-equations';
import { keptXmlTexts } from '../picture-media';
import { Styles, type Style } from '../model/styles';
import type { TabStop } from '../model/tab-stops';
import { settingsWith, settingsXml } from './ooxml-settings';
import { TextDocument, type OoxmlSource } from '../model/text-document';
import { withStandingSource } from '../standing/standing-source';
import { byId } from './ooxml-read';
import { PPR_ORDER, RPR_ORDER, WRITTEN_W_NS, XML_HEAD, declarations } from './ooxml-names';
import { ooxmlFieldXml } from './ooxml-fields';
import { footnoteIds, footnotesPartXml } from './ooxml-notes';
import {
  keptCommentIds,
  COMMENT_RELATIONSHIPS,
  ooxmlCommentIds,
  ooxmlCommentMarkXml,
  ooxmlCommentsXml,
} from './ooxml-comments';
import { ooxmlTableXml } from './ooxml-tables';
import { Blocks, type Table } from '../model/tables';
import { DocumentTabs, type DocumentTab, type DocumentTabFlow } from '../model/document-tabs';
import {
  abstractNumXml,
  ordered,
  paragraphPropsChildren,
  runPropsChildren,
  sectionXml,
} from './ooxml-props';
import {
  Suggestions,
  type BlockSuggestionKind,
  type FileSuggestionMark,
  type InlineSuggested,
  type ParagraphSuggested,
} from '../model/suggestions';
import {
  OoxmlRevisionIds,
  paragraphChangeXml,
  paragraphMarkXml,
  revisionAttributes,
  runChangeXml,
  withParagraphMark,
  wrapRevisions,
} from './ooxml-suggestions';

/** The font Word writes maths in (objects.md "Equations in the formats", written). */
const MATHS_FONT = 'Cambria Math';

const STYLE_ORDER =
  'name aliases basedOn next link autoRedefine hidden uiPriority semiHidden unhideWhenUsed qFormat locked personal personalCompose personalReply rsid pPr rPr tblPr trPr tcPr tblStylePr'.split(
    ' ',
  );

function mergeNamespaces(
  kept: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const extra = Object.entries(kept ?? {}).filter(
    ([p, uri]) => p !== '' && !(p in WRITTEN_W_NS) && !Object.values(WRITTEN_W_NS).includes(uri),
  );
  return { ...WRITTEN_W_NS, ...Object.fromEntries(extra) };
}

// A document tab's attributes on a `w:sectPr`, by any prefix (standard-mapping.md "Document tabs").
const TAB_ATTRIBUTE = /\s[\w.-]+:tab-(?:id|name|depth|emoji)="[^"]*"/g;
const SECTPR_OPEN = /^<((?:[\w.-]+:)?sectPr)\b([^>]*?)(\/?)>/;

/** The `w:sectPr` carrying the tab it ends, and no other's: a kept one may still name the tab it ended when read. */
function withTab(sectPr: string, tab: DocumentTab | undefined): string {
  return sectPr.replace(SECTPR_OPEN, (_m, name: string, attributes: string, close: string) => {
    const own = tab
      ? ` livedoc:tab-id="${escapeXmlAttribute(tab.id)}" livedoc:tab-name="${escapeXmlAttribute(tab.name)}" livedoc:tab-depth="${tab.depth}"${tab.emoji === undefined ? '' : ` livedoc:tab-emoji="${escapeXmlAttribute(tab.emoji)}"`}`
      : '';
    return `<${name}${attributes.replace(TAB_ATTRIBUTE, '')}${own}${close}>`;
  });
}

class OoxmlWriter {
  readonly doc: TextDocument;
  /** The document tabs as one flow, each after the first opened by a section break; none when written plainly. */
  readonly flow: DocumentTabFlow | undefined;
  /** The tab the section being written ends, when it ends one. */
  #tabEnding: DocumentTab | undefined;
  readonly source: OoxmlSource | undefined;
  readonly ns: Record<string, string>;
  readonly mainPart: string;
  readonly stylesPart: string;
  readonly numberingPart: string;
  readonly rels: RelationshipList;
  readonly numIds = new Map<string, string>();
  // Each list paragraph's num: its list's, or, from a restart on, a num of the list's own (standard-mapping.md "Lists").
  readonly paragraphNumIds = new Map<Paragraph, string>();
  readonly restartNums: { numId: string; list: string; level: number; start: number }[] = [];
  readonly defaultStyle: string | undefined;
  /** The relationships links are written to: the main part's, or a header's while it is written. */
  partRels: RelationshipList;
  /** The header and footer parts the sections name. */
  readonly headerParts: HeaderPartsWriter;
  /** Each of the body's notes with its footnote's id (page-layout.md "Footnotes"). */
  readonly noteIds: Map<Note, string>;
  /** Each thread's comments' `w:id`s, by the thread (review.md "How a comment is kept"). */
  readonly commentIds: Map<string, number[]>;
  /** The media the pictures written hold, by the part each is written at (objects.md "In the formats"). */
  readonly mediaParts = new Map<string, HeldPictureMedia>();
  /** The last `wp:docPr` id given: numbered after those kept content holds. */
  #pictureId: number;
  #bookmarkId: number;
  /** Each section's place among the sections, by the section itself. */
  readonly #sectionAt = new Map<Section, number>();
  /** The tracked changes' w:ids (review.md "In the files"). */
  readonly revisionIds: OoxmlRevisionIds;
  /** Each paragraph carrying the next one's break or join on its mark. */
  readonly #markBefore: Map<Paragraph, ParagraphSuggested>;
  /** The suggested section breaks written in the paragraph before them, its mark theirs, as Word writes one. */
  readonly #sectionsInParagraph = new Set<SectionBreak>();

  constructor(tabbed: TextDocument) {
    // Whole-document walks (sections, notes, lists) read every tab's blocks as one flow.
    this.flow = DocumentTabs.isPlain(tabbed) ? undefined : DocumentTabs.flow(tabbed);
    const { tabs: _, ...rest } = tabbed;
    const doc: TextDocument = this.flow ? { ...rest, body: this.flow.blocks } : tabbed;
    this.doc = doc;
    const source = doc.source?.format === 'ooxml' ? doc.source : undefined;
    this.source = source;
    this.ns = mergeNamespaces(source?.documentNamespaces);
    this.mainPart = source?.mainPart ?? 'word/document.xml';
    this.stylesPart = source?.stylesPart ?? 'word/styles.xml';
    this.numberingPart = source?.numberingPart ?? 'word/numbering.xml';
    // Header and footer relationships stay listed so a part written back keeps its id; unused ones are taken away.
    // Comments parts a document read before threads were held keeps as they came, unless threads are written fresh.
    const fresh = (doc.comments?.length ?? 0) > 0;
    const keptRels = (source?.relationships.get(this.mainPart) ?? []).filter(
      (r) =>
        r.type !== RELATIONSHIP_TYPES.styles &&
        r.type !== RELATIONSHIP_TYPES.numbering &&
        !(fresh && COMMENT_RELATIONSHIPS.has(r.type)),
    );
    const original = source?.relationships.get(this.mainPart) ?? [];
    // The styles and numbering relationships keep their ids when the file had them.
    this.rels = new RelationshipList(
      [
        ...keptRels,
        ...original.filter(
          (r) => r.type === RELATIONSHIP_TYPES.styles || r.type === RELATIONSHIP_TYPES.numbering,
        ),
      ],
      this.mainPart,
    );
    this.#pictureId = keptDocPrIds(doc);
    this.#bookmarkId = keptBookmarkIds(doc);
    this.partRels = this.rels;
    this.defaultStyle = doc.styles.find((s) => s.role === 'normal' && s.family === 'paragraph')?.id;
    const sections = [
      doc.section,
      ...doc.body.filter((b): b is SectionBreak => b.type === 'section'),
    ];
    sections.forEach((s, i) => this.#sectionAt.set(s, i));
    this.headerParts = new HeaderPartsWriter(this, sections);
    this.noteIds = footnoteIds(Notes.all(doc.body), source?.footnotes);
    this.commentIds = ooxmlCommentIds(doc.comments ?? [], keptCommentIds(keptXmlTexts(doc)));
    this.assignNumIds();
    this.revisionIds = new OoxmlRevisionIds(Suggestions.marks(doc.body));
    this.#markBefore = Suggestions.marksBefore(doc.body);
    // A suggested section break goes in the paragraph before it, where its mark is free; else in an empty paragraph
    // of its own (standard-mapping.md "Suggested blocks").
    doc.body.forEach((block, i) => {
      const previous = doc.body[i - 1];
      const suggested = block.type === 'section' ? block.suggested : undefined;
      if (!suggested || previous?.type !== 'paragraph' || this.#markBefore.has(previous)) return;
      this.#markBefore.set(
        previous,
        suggested.insertion ? { break: suggested.insertion } : { join: suggested.deletion! },
      );
      this.#sectionsInParagraph.add(block as SectionBreak);
    });
  }

  kept(xml: KeptXml, ns: Readonly<Record<string, string>> = this.ns): string {
    return keptXmlWithin(xml, ns);
  }

  assignNumIds(): void {
    const used = new Set<string>();
    const ids = Object.keys(this.doc.lists);
    for (const id of ids)
      if (/^[1-9]\d*$/.test(id)) {
        this.numIds.set(id, id);
        used.add(id);
      }
    let next = 1;
    for (const id of ids) {
      if (this.numIds.has(id)) continue;
      while (used.has(String(next))) next += 1;
      this.numIds.set(id, String(next));
      used.add(String(next));
    }
    const current = new Map(this.numIds);
    for (const block of Blocks.paragraphs(this.doc.body)) {
      if (!block.list || !current.has(block.list.id)) continue;
      const { id, level, restart } = block.list;
      if (restart !== undefined) {
        while (used.has(String(next))) next += 1;
        const numId = String(next);
        used.add(numId);
        this.restartNums.push({ numId, list: id, level, start: restart });
        current.set(id, numId);
      }
      this.paragraphNumIds.set(block, current.get(id)!);
    }
  }

  sectPr(section: Section): string {
    return withTab(this.ownSectPr(section), this.#tabEnding);
  }

  /** The tab ending where this section break opens the next one. */
  tabEndingAt(block: Block | undefined): DocumentTab | undefined {
    const k = block?.type === 'section' ? (this.flow?.opens.indexOf(block) ?? -1) : -1;
    return k < 0 ? undefined : this.flow!.tabs[k];
  }

  ownSectPr(section: Section): string {
    const at = this.#sectionAt.get(section) ?? 0;
    const values = {
      start: section.start,
      setup: section.setup,
      references: this.headerParts.signature(section),
      numberStart: section.numberStart,
      lineNumbers: section.lineNumbers,
    };
    if (section.kept && keptStillHolds(section.kept, values)) {
      // Its references name the parts by the ids they had: each part is written again under its name.
      this.headerParts.referencesXml(section, at);
      return this.kept(section.kept.xml);
    }
    return sectionXml(
      section.start,
      section.setup,
      (section.kept?.residue ?? []).map((r) => this.kept(r)),
      section.kept?.xml.xml,
      {
        references: this.headerParts.referencesXml(section, at),
        titlePage: section.headers?.differentFirst === true,
        numberStart: section.numberStart,
        lineNumbers: section.lineNumbers,
      },
    );
  }

  pPr(p: Paragraph, ends: Section | undefined): string {
    const list = p.list && {
      id: this.paragraphNumIds.get(p) ?? this.numIds.get(p.list.id) ?? p.list.id,
      level: p.list.level,
    };
    const values = {
      style: p.style,
      props: p.props,
      list,
      section: ends && {
        start: ends.start,
        setup: ends.setup,
        references: this.headerParts.signature(ends),
      },
    };
    // A paragraph ending a document tab writes its section's tab afresh.
    const mark = this.#markBefore.get(p);
    const change = p.suggested?.format;
    const tracked = mark !== undefined || change !== undefined;
    if (p.kept && !tracked && !(ends && this.#tabEnding) && keptStillHolds(p.kept, values)) {
      if (ends) this.headerParts.referencesXml(ends, this.#sectionAt.get(ends) ?? 0);
      return this.kept(p.kept.xml);
    }
    const numbered = list;
    // The default paragraph style is what a paragraph without `w:pStyle` has: it is not named.
    const style = p.style === this.defaultStyle ? undefined : p.style;
    const children = ordered(
      PPR_ORDER,
      paragraphPropsChildren(
        style,
        p.props,
        numbered,
        ends && this.sectPr(ends),
        this.inheritedTabs(p.style),
      ),
      this.markedResidue(
        (p.kept?.residue ?? []).map((r) => this.kept(r)),
        mark,
      ),
    );
    const before = change && this.paragraphBefore(change.before);
    const changed = change ? paragraphChangeXml(change, before!, this.revisionIds) : '';
    return children || changed ? `<w:pPr>${children}${changed}</w:pPr>` : '';
  }

  /** A paragraph's kept properties with the next paragraph's break or join put on its mark's `w:rPr`. */
  markedResidue(residue: string[], mark: ParagraphSuggested | undefined): string[] {
    if (!mark) return residue;
    const marks = paragraphMarkXml(mark, this.revisionIds);
    const at = residue.findIndex((xml) => /^<(?:[\w.-]+:)?rPr\b/.test(xml));
    if (at === -1) return [...residue, withParagraphMark(undefined, marks)];
    return residue.map((xml, i) => (i === at ? withParagraphMark(xml, marks) : xml));
  }

  /** A paragraph format suggestion's properties before, as `w:pPr` children. */
  paragraphBefore(before: NonNullable<ParagraphSuggested['format']>['before']): string {
    const list = before.list && {
      id: this.numIds.get(before.list.id) ?? before.list.id,
      level: before.list.level,
    };
    const style = before.style === this.defaultStyle ? undefined : before.style;
    return ordered(
      PPR_ORDER,
      paragraphPropsChildren(
        style,
        before.props,
        list,
        undefined,
        this.inheritedTabs(before.style),
      ),
      [],
    );
  }

  rPr(inline: {
    style?: string;
    props: TextProps;
    kept?: Inline['kept'];
    suggested?: InlineSuggested;
  }): string {
    const change = inline.suggested?.format;
    if (
      !change &&
      inline.kept &&
      keptStillHolds(inline.kept, { style: inline.style, props: inline.props })
    )
      return this.kept(inline.kept.xml);
    const before =
      change &&
      runChangeXml(
        change,
        ordered(RPR_ORDER, runPropsChildren(change.before.style, change.before.props), []),
        this.revisionIds,
      );
    const children = ordered(
      RPR_ORDER,
      { ...runPropsChildren(inline.style, inline.props), rPrChange: before },
      (inline.kept?.residue ?? []).map((r) => this.kept(r)),
    );
    return children ? `<w:rPr>${children}</w:rPr>` : '';
  }

  runXml(run: Extract<Inline, { type: 'run' }>): string {
    const rPr = this.rPr(run);
    const pieces = run.text.split(/(\t|\n)/).filter((s) => s !== '');
    const content = pieces
      .map((piece) => {
        if (piece === '\t') return '<w:tab/>';
        if (piece === '\n') return '<w:br/>';
        const preserve = /^\s|\s$|\s\s/.test(piece) ? ' xml:space="preserve"' : '';
        return `<w:t${preserve}>${escapeXmlText(piece)}</w:t>`;
      })
      .join('');
    return `<w:r>${rPr}${content}</w:r>`;
  }

  /** A picture in line, its media written at its part and named by the part's relationships; none without media. */
  pictureXml(picture: Picture): string {
    const media = Pictures.heldBytes(this.doc, picture.media);
    if (!media) return '';
    const part = ooxmlMediaPart(picture.media, media, this.mainPart);
    this.mediaParts.set(part, media);
    const embed = this.partRels.id(
      RELATIONSHIP_TYPES.image,
      relativeTarget(this.partRels.source, part),
    );
    this.#pictureId += 1;
    return ooxmlPictureXml(picture, this.rPr(picture), embed, this.#pictureId);
  }

  /** The relationship an image watermark names in a header's part, to its media, written at its part. */
  watermarkRelationship(rels: RelationshipList): void {
    const key = Watermarks.mediaOf(this.doc.watermark);
    const media = key === undefined ? undefined : Pictures.heldBytes(this.doc, key);
    if (key === undefined || !media) return;
    const part = ooxmlMediaPart(key, media, this.mainPart);
    this.mediaParts.set(part, media);
    rels.list.push({
      id: WATERMARK_RELATIONSHIP_ID,
      type: RELATIONSHIP_TYPES.image,
      target: relativeTarget(rels.source, part),
    });
  }

  /** A bookmark as Word writes a point: its start and its end at once, numbered after the kept ones. */
  bookmarkXml(bookmark: Bookmark): string {
    if (!bookmark.name) return '';
    this.#bookmarkId += 1;
    const id = this.#bookmarkId;
    return `<w:bookmarkStart w:id="${id}" w:name="${escapeXmlAttribute(bookmark.name)}"/><w:bookmarkEnd w:id="${id}"/>`;
  }

  /** An equation in line: each run in the maths font with the equation's own formatting. */
  equationXml(equation: Equation): string {
    const rPr = this.rPr({ ...equation, props: { ...equation.props, font: MATHS_FONT } });
    return ommlXml(equation.math, rPr);
  }

  /** A paragraph's equations on their own line, aligned as the paragraph is. */
  displayXml(p: Paragraph, pieces: readonly { xml: string }[]): string {
    const align =
      p.props.align ?? Styles.paragraphPropsOf(this.doc.styles, this.doc.defaults, p.style).align;
    const jc = align === 'center' ? 'center' : align === 'end' ? 'right' : 'left';
    return `<m:oMathPara xmlns:m="${M_NS}"><m:oMathParaPr><m:jc m:val="${jc}"/></m:oMathParaPr>${pieces.map((x) => x.xml).join('')}</m:oMathPara>`;
  }

  /** A paragraph; `lead`, a run before its content (a note's number). */
  paragraphXml(p: Paragraph, ends: Section | undefined, lead = ''): string {
    const pieces: { link: string | undefined; xml: string; suggested?: InlineSuggested }[] =
      p.inlines.map((i) => ({
        link: i.link,
        suggested: i.type === 'comment' ? undefined : i.suggested,
        xml:
          i.type === 'run'
            ? this.runXml(i)
            : i.type === 'field'
              ? ooxmlFieldXml(i.field, this.runXml({ ...i, type: 'run' }))
              : i.type === 'note'
                ? this.markXml(i)
                : i.type === 'picture'
                  ? this.pictureXml(i)
                  : i.type === 'equation'
                    ? this.equationXml(i)
                    : i.type === 'bookmark'
                      ? this.bookmarkXml(i)
                      : i.type === 'comment'
                        ? ooxmlCommentMarkXml(i.edge, this.commentIds.get(i.id) ?? [])
                        : this.kept(i.xml),
      }));
    // A paragraph of only equations is a display equation, as Word writes one (objects.md "Equations in the formats").
    const display =
      p.inlines.length > 0 && p.inlines.every((i) => i.type === 'equation' && i.link === undefined);
    if (display)
      pieces.splice(0, pieces.length, { link: undefined, xml: this.displayXml(p, pieces) });
    let content = '';
    for (let i = 0; i < pieces.length;) {
      const link = pieces[i]!.link;
      let j = i;
      while (j < pieces.length && pieces[j]!.link === link) j++;
      const xml = wrapRevisions(pieces.slice(i, j), this.revisionIds);
      if (link === undefined) content += xml;
      else if (link.startsWith('#'))
        content += `<w:hyperlink w:anchor="${escapeXmlAttribute(link.slice(1))}">${xml}</w:hyperlink>`;
      else
        content += `<w:hyperlink r:id="${this.partRels.id(RELATIONSHIP_TYPES.hyperlink, link, true)}">${xml}</w:hyperlink>`;
      i = j;
    }
    const checked = p.list?.checked ? ' livedoc:checked="true"' : '';
    // Word has no column break before: a column break at the paragraph's start holds it.
    const columnBreak = p.props.columnBreakBefore ? '<w:r><w:br w:type="column"/></w:r>' : '';
    return `<w:p${checked}>${this.pPr(p, ends)}${lead}${columnBreak}${content}</w:p>`;
  }

  /** A note's mark: a run naming its footnote, superscript unless its own style or kept formatting says how. */
  markXml(note: Note): string {
    const id = this.noteIds.get(note);
    if (id === undefined) return '';
    const holds = note.kept && keptStillHolds(note.kept, { style: note.style, props: note.props });
    const rPr = this.rPr(
      holds || note.style ? note : { ...note, props: { vertical: 'super', ...note.props } },
    );
    return `<w:r>${rPr}<w:footnoteReference w:id="${id}"/></w:r>`;
  }

  /** A table, its cells' blocks written as the body's. */
  tableXml(table: Table): string {
    return ooxmlTableXml(
      {
        kept: (xml) => this.kept(xml),
        blocksXml: (blocks, suggested) =>
          this.blocksXml(
            suggested ? Suggestions.overlaid(blocks, suggested.kind, suggested.mark) : blocks,
          ),
        revision: (suggested, of) => this.markRevision(suggested, of),
      },
      table,
    );
  }

  /**
   * A whole block's suggestion as an empty `w:ins` or `w:del`, for a row's or a paragraph mark's properties, or a
   * `w:cellIns` or `w:cellDel` for a cell's.
   */
  markRevision(
    { kind, mark }: { kind: BlockSuggestionKind; mark: FileSuggestionMark },
    of: 'row' | 'cell' = 'row',
  ): string {
    const name =
      of === 'cell'
        ? kind === 'insertion'
          ? 'cellIns'
          : 'cellDel'
        : kind === 'insertion'
          ? 'ins'
          : 'del';
    return `<w:${name} ${revisionAttributes(mark, this.revisionIds)}/>`;
  }

  /**
   * A table of contents as Word writes one (standard-mapping.md "Tables of contents"): a `w:sdt` of the Table of
   * Contents gallery holding the entries, the first opening its TOC field, the last closing it.
   */
  contentsXml(block: TableOfContents): string {
    const suggested = Suggestions.ofBlock(block.suggested);
    const instruction = `TOC \\o "1-${block.levels}" \\h \\z \\u${block.look === 'links' ? ' \\n' : ''}`;
    // A suggested table of contents' field is in its change too, as Word writes one (standard-mapping.md).
    const tracked = (xml: string) =>
      suggested
        ? wrapRevisions(
            [{ xml, suggested: { [suggested.kind]: suggested.mark } }],
            this.revisionIds,
          )
        : xml;
    const begin = tracked(
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${escapeXmlAttribute(instruction)} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`,
    );
    const end = tracked('<w:r><w:fldChar w:fldCharType="end"/></w:r>');
    // The field first, so its change keeps the file's number for the table of contents' suggestion.
    const entries = (
      suggested
        ? (Suggestions.overlaid(block.entries, suggested.kind, suggested.mark) as Paragraph[])
        : block.entries
    ).map((p) => this.paragraphXml(p, undefined));
    if (entries.length === 0) entries.push('<w:p/>');
    entries[0] = withFieldStart(entries[0]!, begin);
    const last = entries.length - 1;
    entries[last] = entries[last]!.replace(/(<\/w:p>|<w:p\/>)$/, (close) =>
      close === '<w:p/>' ? `<w:p>${end}</w:p>` : `${end}</w:p>`,
    );
    return `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>${entries.join('')}</w:sdtContent></w:sdt>`;
  }

  /** Blocks of a cell: paragraphs, tables and kept elements. */
  blocksXml(blocks: readonly Block[]): string {
    return blocks
      .map((b) =>
        b.type === 'paragraph'
          ? this.paragraphXml(b, undefined)
          : b.type === 'table'
            ? this.tableXml(b)
            : b.type === 'kept'
              ? this.kept(b.xml)
              : '',
      )
      .join('');
  }

  bodyXml(): string {
    const out: string[] = [];
    let current: Section = this.doc.section;
    const blocks: readonly Block[] = this.doc.body;
    blocks.forEach((block, i) => {
      const next = blocks[i + 1];
      // A suggested section break's properties are in an empty paragraph of its own, its mark tracked (standard-mapping.md).
      const ends =
        next?.type === 'section' && (!next.suggested || this.#sectionsInParagraph.has(next))
          ? current
          : undefined;
      this.#tabEnding = this.tabEndingAt(block.type === 'section' ? block : next);
      if (block.type === 'paragraph') out.push(this.paragraphXml(block, ends));
      else if (block.type === 'kept' || block.type === 'table' || block.type === 'contents') {
        out.push(
          block.type === 'kept'
            ? this.kept(block.xml)
            : block.type === 'table'
              ? this.tableXml(block)
              : this.contentsXml(block),
        );
        if (ends) out.push(`<w:p><w:pPr>${this.sectPr(ends)}</w:pPr></w:p>`);
      } else {
        const previous = blocks[i - 1];
        const suggested = this.#sectionsInParagraph.has(block)
          ? undefined
          : Suggestions.ofBlock(block.suggested);
        if (suggested)
          out.push(
            `<w:p><w:pPr><w:rPr>${this.markRevision(suggested)}</w:rPr>${this.sectPr(current)}</w:pPr></w:p>`,
          );
        else if (!previous || previous.type === 'section')
          out.push(`<w:p><w:pPr>${this.sectPr(current)}</w:pPr></w:p>`);
        current = block satisfies SectionBreak;
      }
    });
    this.#tabEnding = this.flow?.tabs.at(-1);
    out.push(this.sectPr(current));
    this.#tabEnding = undefined;
    return out.join('');
  }

  documentXml(): string {
    const ignorable = [
      ...new Set([...(this.source?.ignorable ?? []).filter((p) => p in this.ns), 'livedoc']),
    ].join(' ');
    const color = this.doc.section.setup.pageColor;
    const background = color ? `<w:background w:color="${colourToOoxml(color)}"/>` : '';
    return `${XML_HEAD}<w:document${declarations(this.ns)} mc:Ignorable="${ignorable}">${background}<w:body>${this.bodyXml()}</w:body></w:document>\n`;
  }

  /** The stops a paragraph or style of this parent inherits, what its `w:tabs` is written over. */
  inheritedTabs(style: string | undefined): readonly TabStop[] {
    return Styles.paragraphPropsOf(this.doc.styles, this.doc.defaults, style).tabStops ?? [];
  }

  styleXml(style: Style): string {
    const { kept, ...values } = style;
    if (kept && keptStillHolds(kept, values))
      return this.kept(kept.xml, mergeNamespaces(this.source?.stylesNamespaces));
    const { outlineLevel, ...paragraph } = style.paragraph;
    const pPr = ordered(
      PPR_ORDER,
      paragraphPropsChildren(
        undefined,
        { ...paragraph, outlineLevel },
        undefined,
        undefined,
        this.inheritedTabs(style.parent),
      ),
      [],
    );
    const rPr = ordered(RPR_ORDER, runPropsChildren(undefined, style.text), []);
    const tag = (local: string, v: string | undefined) =>
      v === undefined ? undefined : `<w:${local} w:val="${escapeXmlAttribute(v)}"/>`;
    const children = ordered(
      STYLE_ORDER,
      {
        name: tag('name', style.name),
        basedOn: tag('basedOn', style.parent),
        next: tag('next', style.next),
        pPr: pPr && style.family === 'paragraph' ? `<w:pPr>${pPr}</w:pPr>` : undefined,
        rPr: rPr ? `<w:rPr>${rPr}</w:rPr>` : undefined,
      },
      (kept?.residue ?? []).map((r) => this.kept(r)),
    );
    const isDefault = style.role === 'normal' ? ' w:default="1"' : '';
    return `<w:style w:type="${style.family === 'text' ? 'character' : 'paragraph'}"${isDefault} w:styleId="${escapeXmlAttribute(style.id)}">${children}</w:style>`;
  }

  stylesXml(): string {
    const ns = mergeNamespaces(this.source?.stylesNamespaces);
    const { kept, ...values } = this.doc.defaults;
    const defaults =
      kept && keptStillHolds(kept, values)
        ? this.kept(kept.xml, ns)
        : `<w:docDefaults><w:rPrDefault><w:rPr>${ordered(RPR_ORDER, runPropsChildren(undefined, values.text), [])}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${ordered(PPR_ORDER, paragraphPropsChildren(undefined, values.paragraph, undefined, undefined), [])}</w:pPr></w:pPrDefault></w:docDefaults>`;
    const keptStyles = this.source?.styles ?? [];
    const latent = keptStyles
      .filter((k) => /^<(?:\w+:)?latentStyles/.test(k.xml))
      .map((k) => this.kept(k, ns));
    const others = keptStyles
      .filter((k) => !/^<(?:\w+:)?latentStyles/.test(k.xml))
      .map((k) => this.kept(k, ns));
    return `${XML_HEAD}<w:styles${declarations(ns)}>${defaults}${latent.join('')}${this.doc.styles.map((s) => this.styleXml(s)).join('')}${others.join('')}</w:styles>\n`;
  }

  numberingXml(): string | undefined {
    const lists = Object.entries(this.doc.lists);
    if (lists.length === 0 && !this.source?.numberingPart) return undefined;
    const ns = mergeNamespaces(this.source?.numberingNamespaces);
    const abstracts = new Map<string, string>();
    const nums: string[] = [];
    const usedAbstract = new Set(
      lists.map(([, l]) => l.kept?.name).filter((n): n is string => n !== undefined),
    );
    let nextAbstract = 0;
    const abstractOf = new Map<string, string>();
    for (const [id, list] of lists) {
      const numId = this.numIds.get(id)!;
      if (list.kept?.name && keptStillHolds(list.kept, list.levels) && numId === id) {
        const abstract = list.kept.residue[0];
        if (abstract) abstracts.set(list.kept.name, this.kept(abstract, ns));
        nums.push(this.kept(list.kept.xml, ns));
        abstractOf.set(id, list.kept.name);
        continue;
      }
      while (usedAbstract.has(String(nextAbstract))) nextAbstract += 1;
      const abstractId = String(nextAbstract);
      usedAbstract.add(abstractId);
      abstracts.set(abstractId, abstractNumXml(abstractId, list.levels));
      abstractOf.set(id, abstractId);
      nums.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="${abstractId}"/></w:num>`);
    }
    for (const { numId, list, level, start } of this.restartNums)
      nums.push(
        `<w:num w:numId="${numId}"><w:abstractNumId w:val="${escapeXmlAttribute(abstractOf.get(list)!)}"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`,
      );
    const kept = this.source?.numbering ?? [];
    const pictures = kept
      .filter((k) => /^<(?:\w+:)?numPicBullet/.test(k.xml))
      .map((k) => this.kept(k, ns));
    const rest = kept
      .filter((k) => !/^<(?:\w+:)?numPicBullet/.test(k.xml))
      .map((k) => this.kept(k, ns));
    return `${XML_HEAD}<w:numbering${declarations(ns)} mc:Ignorable="livedoc">${pictures.join('')}${[...abstracts.values()].join('')}${nums.join('')}${rest.join('')}</w:numbering>\n`;
  }
}

const COMMENTS_PART = 'word/comments.xml';
const COMMENTS_EXTENDED_PART = 'word/commentsExtended.xml';
/** The text document as a `.docx` package. */
export function writeOoxml(held: TextDocument, generator: string): Uint8Array<ArrayBuffer> {
  const document = withStandingSource(held);
  const w = new OoxmlWriter(document);
  const encode = (text: string) => new TextEncoder().encode(text);
  const documentXml = w.documentXml();
  const numbering = w.numberingXml();
  const source = w.source;
  const parts: OoxmlPart[] = [
    {
      name: 'docProps/core.xml',
      contentType: OOXML_CONTENT_TYPES.coreProperties,
      data: encode(ooxmlCoreXml(document.metadata)),
    },
    {
      name: 'docProps/app.xml',
      contentType: OOXML_CONTENT_TYPES.extendedProperties,
      data: encode(
        ooxmlAppXml(
          document.metadata,
          statisticsOf(TextDocument.paragraphTexts(document)),
          generator,
        ),
      ),
    },
    { name: w.mainPart, contentType: OOXML_CONTENT_TYPES.document, data: encode(documentXml) },
    { name: w.stylesPart, contentType: OOXML_CONTENT_TYPES.styles, data: encode(w.stylesXml()) },
  ];
  w.rels.id(RELATIONSHIP_TYPES.styles, relativeTarget(w.mainPart, w.stylesPart));
  if (numbering) {
    parts.push({
      name: w.numberingPart,
      contentType: OOXML_CONTENT_TYPES.numbering,
      data: encode(numbering),
    });
    w.rels.id(RELATIONSHIP_TYPES.numbering, relativeTarget(w.mainPart, w.numberingPart));
  }
  // Header and footer relationships no section names any more are taken away.
  const named = w.headerParts.ids();
  w.rels.list.splice(
    0,
    w.rels.list.length,
    ...w.rels.list.filter(
      (r) =>
        (r.type !== RELATIONSHIP_TYPES.header && r.type !== RELATIONSHIP_TYPES.footer) ||
        named.has(r.id),
    ),
  );
  const footnotesPart = source?.footnotes?.part ?? 'word/footnotes.xml';
  const writing = [...w.headerParts.parts().map(({ name }) => name), footnotesPart, w.mainPart];
  bringMovedRelationships(w.rels, documentXml, source, writing);
  // Each header and footer a section names, its part's relationships the ones it came with and its links.
  const storyRels = new Map<string, readonly Relationship[]>();
  for (const { story, name, kind } of w.headerParts.parts()) {
    const rels = new RelationshipList(
      (source?.relationships.get(name) ?? []).filter(
        (r) => r.type !== RELATIONSHIP_TYPES.hyperlink,
      ),
      name,
    );
    const xml = w.headerParts.partXml(kind, story, rels);
    // An image watermark names its picture by its own relationship id (page-layout.md "Watermark", "In the file").
    if (xml.includes(`r:id="${WATERMARK_RELATIONSHIP_ID}"`)) w.watermarkRelationship(rels);
    bringMovedRelationships(rels, xml, source, writing);
    parts.push({ name, contentType: OOXML_CONTENT_TYPES[kind], data: encode(xml) });
    if (rels.list.length > 0) storyRels.set(name, byId(rels.list));
  }
  // The footnotes part, when there are notes or kept footnotes; its relationship taken away when there are neither.
  const keptFootnotes = source?.footnotes;
  if (w.noteIds.size > 0 || (keptFootnotes?.kept.length ?? 0) > 0) {
    const name = footnotesPart;
    const rels = new RelationshipList(
      (source?.relationships.get(name) ?? []).filter(
        (r) => r.type !== RELATIONSHIP_TYPES.hyperlink,
      ),
      name,
    );
    const xml = footnotesPartXml(w, w.noteIds, keptFootnotes, rels);
    bringMovedRelationships(rels, xml, source, writing);
    parts.push({ name, contentType: OOXML_CONTENT_TYPES.footnotes, data: encode(xml) });
    w.rels.id(RELATIONSHIP_TYPES.footnotes, relativeTarget(w.mainPart, name));
    if (rels.list.length > 0) storyRels.set(name, byId(rels.list));
  } else
    w.rels.list.splice(
      0,
      w.rels.list.length,
      ...w.rels.list.filter((r) => r.type !== RELATIONSHIP_TYPES.footnotes),
    );
  // The comments parts, written fresh from the threads (review.md "How a comment is kept").
  const threads = (document.comments ?? []).filter((t) => w.commentIds.has(t.id));
  if (threads.length > 0) {
    const xml = ooxmlCommentsXml(threads, w.commentIds);
    parts.push(
      {
        name: COMMENTS_PART,
        contentType: OOXML_CONTENT_TYPES.comments,
        data: encode(xml.comments),
      },
      {
        name: COMMENTS_EXTENDED_PART,
        contentType: OOXML_CONTENT_TYPES.commentsExtended,
        data: encode(xml.extended),
      },
    );
    w.rels.id(RELATIONSHIP_TYPES.comments, relativeTarget(w.mainPart, COMMENTS_PART));
    w.rels.id(
      RELATIONSHIP_TYPES.commentsExtended,
      relativeTarget(w.mainPart, COMMENTS_EXTENDED_PART),
    );
  }
  // A new file's settings, or an arriving file's that held none, written whole; an arriving file's own kept as they
  // came unless pageless changed (standard-mapping.md "Extensions").
  const sourceSettings = source?.parts.find((p) => p.mediaType === OOXML_CONTENT_TYPES.settings);
  const pageless = document.pageless === true;
  const evenAndOdd = w.headerParts.evenAndOdd;
  if (!sourceSettings && (!source || pageless || evenAndOdd)) {
    parts.push({
      name: 'word/settings.xml',
      contentType: OOXML_CONTENT_TYPES.settings,
      data: encode(
        `${XML_HEAD}${settingsXml(document.defaults.paragraph.tabInterval, { pageless, evenAndOdd })}\n`,
      ),
    });
    w.rels.id(RELATIONSHIP_TYPES.settings, relativeTarget(w.mainPart, 'word/settings.xml'));
  }
  const rewritten =
    sourceSettings &&
    settingsWith(new TextDecoder().decode(sourceSettings.data), { pageless, evenAndOdd });
  if (sourceSettings && rewritten)
    parts.push({
      name: sourceSettings.name,
      contentType: sourceSettings.mediaType,
      data: encode(rewritten),
    });
  const written = new Set(parts.map((p) => p.name));
  // A header or footer part no section names any more is not written.
  const isStory = (mediaType: string) =>
    mediaType === OOXML_CONTENT_TYPES.header || mediaType === OOXML_CONTENT_TYPES.footer;
  for (const part of source?.parts ?? [])
    if (!written.has(part.name) && !isStory(part.mediaType))
      parts.push({ name: part.name, contentType: part.mediaType, data: part.data });
  // Each picture's media once, at its part; one kept content still names is written as kept.
  for (const [name, media] of w.mediaParts)
    if (!parts.some((p) => p.name === name))
      parts.push({ name, contentType: media.mediaType, data: media.bytes });
  const output = new Set(parts.map((p) => p.name));
  const packageOriginal = source?.relationships.get('') ?? [];
  // Every id the package had is taken, so a relationship it lacked (Google Docs writes no core properties) gets a new one.
  const pkg = new RelationshipList(packageOriginal);
  const idFor = (type: string) => packageOriginal.find((r) => r.type === type)?.id;
  const ordered: Relationship[] = [
    {
      id: idFor(RELATIONSHIP_TYPES.officeDocument) ?? '',
      type: RELATIONSHIP_TYPES.officeDocument,
      target: w.mainPart,
    },
    {
      id: idFor(RELATIONSHIP_TYPES.coreProperties) ?? '',
      type: RELATIONSHIP_TYPES.coreProperties,
      target: 'docProps/core.xml',
    },
    {
      id: idFor(RELATIONSHIP_TYPES.extendedProperties) ?? '',
      type: RELATIONSHIP_TYPES.extendedProperties,
      target: 'docProps/app.xml',
    },
  ];
  const packageRels = [
    ...ordered.map((r) => (r.id ? r : { ...r, id: pkg.id(r.type, r.target) })),
    ...pkg.list.filter((r) => !ordered.some((o) => o.type === r.type)),
  ];
  const unique = packageRels.filter((r, i) => packageRels.findIndex((x) => x.id === r.id) === i);
  const relationships = new Map<string, readonly Relationship[]>([
    ['', byId(unique)],
    [w.mainPart, byId(w.rels.list)],
  ]);
  for (const [from, rels] of source?.relationships ?? [])
    if (from !== '' && from !== w.mainPart && !written.has(from) && output.has(from))
      relationships.set(from, rels);
  for (const [from, rels] of storyRels) relationships.set(from, rels);
  const defaults = new Map(
    [...(source?.defaults ?? [])].filter(([ext]) => ext !== 'rels' && ext !== 'xml'),
  );
  // A Default per extension of the media written, as Word lists them.
  for (const [name, media] of w.mediaParts) {
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    if (!defaults.has(ext)) defaults.set(ext, media.mediaType);
  }
  return writeOoxmlPackage(parts, relationships, defaults);
}

/** A paragraph written with runs put first among its runs, after its properties. */
function withFieldStart(paragraph: string, runs: string): string {
  if (paragraph === '<w:p/>') return `<w:p>${runs}</w:p>`;
  const open = /^<w:p\b[^>]*>(?:<w:pPr\/>|<w:pPr>[\s\S]*?<\/w:pPr>)?/.exec(paragraph)![0];
  return `${open}${runs}${paragraph.slice(open.length)}`;
}

/** The highest bookmark id kept content holds, so the bookmarks written are numbered after it. */
function keptBookmarkIds(document: TextDocument): number {
  let most = -1;
  for (const xml of keptXmlTexts(document))
    for (const match of xml.matchAll(/bookmark(?:Start|End)\b[^>]*?\sw:id="(\d+)"/g))
      most = Math.max(most, Number(match[1]));
  return most;
}

/** The highest `wp:docPr` id kept content holds, so the pictures written are numbered after it. */
function keptDocPrIds(document: TextDocument): number {
  let most = 0;
  for (const xml of keptXmlTexts(document))
    for (const match of xml.matchAll(/docPr\b[^>]*?\sid="(\d+)"/g))
      most = Math.max(most, Number(match[1]));
  return most;
}
