// Text boxes typed in, laid out by the engine (docs/specs/035-pdf-documents/editing-text.md "Typing": reflow, drawn by
// the engine). Each edit is laid out against its fragments' own fonts, each character measured in the font of the
// fragment whose look it takes; a character that font has no glyph for is never handed to the reader: it is set in a
// face of LiveDoc's ("Missing glyphs"), or left out and counted. What laying out gives is what drawing the page takes
// out and puts in (drawn-text-edits.ts): runs of one look, face and format a line, and the underline and
// strikethrough bands. Characters stand where the layout puts them: a run breaks where the reader's own advance would
// put a character elsewhere, so spaced characters are a text object each.
import { ADDED_LOOK } from '../added-text-box';
import {
  BoxLayout,
  drawsNothing,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type SetCharacter,
} from '../box-layout';
import { BoxPlace } from '../box-place';
import { PDF_TEXT_SINGLE_LEADING, TextBoxShape } from '../text-box-shape';
import { BoxText } from '../box-text';
import {
  PDF_TEXT_RULE_EM,
  PDF_TEXT_STRIKE_EM,
  PDF_TEXT_UNDERLINE_EM,
  RunFormat,
  type RunSetting,
} from '../text-format';
import type { BoxFaceStep, FaceStyle, GlyphAnswer } from '../box-faces';
import type { AddedTextBoxLook } from '../added-text-box';
import type { FontSubstitute, PagePoint, TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import type { BoxFaceRack } from './box-face-rack';
import {
  answerCharacters,
  lookFonts,
  shownFontName,
  type CharacterFace,
  type CharacterChoices,
  type LookFont,
} from './box-characters';
import { outOfFrame, type TextFragment } from '../text-fragment';
import type { DrawnRule, DrawnRun, HeldTextEdit } from './drawn-text-edits';
import { pageFonts, type PageFont } from './page-fonts';
import { readTextFragments } from './read-text-fragments';
import type { ReaderFile } from './reader-file';

// How far a character may stand from where the pen of its run is before it starts a run of its own, in points.
const PEN_SLACK_PT = 1e-3;

/** What a box's characters the file's font lacks are set in: the faces read, and in a written file each face's cut. */
export type BoxFaceSupply = {
  readonly rack: BoxFaceRack;
  /** Where the file is written: the characters each face is cut to, every box's. */
  readonly used?: ReadonlyMap<string, ReadonlySet<number>>;
};

/** What measuring a box's characters gives: how each is laid out, how far the reader itself moves past it. */
type Measured = {
  glyphs: SetCharacter[];
  /** Each character's advance as the reader draws it, its spacing left out. */
  drawn: number[];
  /** The face file each character is drawn in where its look's own font lacks it. */
  faces: (string | undefined)[];
  /** The page's look whose font draws each character in a family chosen of the page's own fonts. */
  fontLooks: (number | undefined)[];
  missing: boolean[];
};

/**
 * Each character's advance and size in the font that draws it (its look's, or a face of its chain) as its format sets
 * it; a character no font draws moves nothing. `settings` is each character's setting, none where it is set as its
 * fragment is.
 */
function measure(
  file: ReaderFile,
  fontOf: (look: number) => LookFont | null,
  text: string,
  looks: readonly number[],
  answered: readonly CharacterFace[],
  ownSize: (look: number) => number,
  settings: readonly (RunSetting | undefined)[] = [],
  supply: BoxFaceSupply | null = null,
): Measured {
  const { p } = file;
  const width = file.alloc(4);
  const known = new Map<string, number | null>();
  try {
    const glyphs: SetCharacter[] = [];
    const drawn: number[] = [];
    const faces: (string | undefined)[] = [];
    const fontLooks: (number | undefined)[] = [];
    const missing: boolean[] = [];
    for (let at = 0; at < text.length; at += 1) {
      const look = looks[at]!;
      const font = fontOf(look)!;
      const unit = text.charCodeAt(at);
      const answer = answered[at]!;
      const face = answer.kind === 'face' ? answer.file : undefined;
      const fontLook = answer.kind === 'file' ? answer.look : undefined;
      const key = `${look}:${face ?? fontLook ?? ''}:${unit}`;
      if (!known.has(key)) {
        const handle =
          answer.kind === 'own'
            ? font.font
            : fontLook !== undefined
              ? (fontOf(fontLook)?.font ?? 0)
              : face && supply
                ? supply.rack.fontOf(file, face, supply.used?.get(face))
                : 0;
        known.set(
          key,
          handle && p.FPDFFont_GetGlyphWidth(handle, unit, font.own, width)
            ? file.runtime.getValue(width, 'float') * font.scale
            : null,
        );
      }
      const advance = known.get(key) ?? null;
      const own = ownSize(look);
      const setting = settings[at];
      const shown =
        drawsNothing(text[at]) || advance === null
          ? 0
          : setting
            ? advance * (setting.size / own) * setting.scale
            : advance;
      const spacing = shown > 0 && setting ? setting.spacing : 0;
      glyphs.push({ advance: shown + spacing, size: setting?.size ?? own });
      drawn.push(shown);
      faces.push(advance === null ? undefined : face);
      fontLooks.push(advance === null ? undefined : fontLook);
      missing.push(advance === null && !drawsNothing(text[at]));
    }
    return { glyphs, drawn, faces, fontLooks, missing };
  } finally {
    file.free(width);
  }
}

/** A box's characters as they are drawn: each one's look, format and setting, its fragment's own size. */
type Characters = {
  readonly text: string;
  readonly looks: readonly number[];
  readonly formats: readonly (RunFormat | undefined)[];
  readonly settings: readonly (RunSetting | undefined)[];
  readonly own: (look: number) => number;
};

/**
 * The runs a laid-out box is drawn as: a run breaks at another look, face or format, a missing glyph, or wherever the
 * reader's own advance would put the next character elsewhere (a stretched space, a spaced character).
 */
function runsOf(
  chars: Characters,
  measured: Measured,
  layout: BoxLayout,
  turn: number,
): DrawnRun[] {
  const { missing, drawn, faces, fontLooks } = measured;
  const { text, looks, formats, settings } = chars;
  const runs: DrawnRun[] = [];
  for (const line of layout.lines) {
    let run: { at: number; text: string; x: number; pen: number } | null = null;
    const close = () => {
      if (run?.text.trim()) {
        const format = formats[run.at];
        const setting = settings[run.at];
        const own = chars.own(looks[run.at]!);
        runs.push({
          look: looks[run.at]!,
          text: run.text,
          origin: outOfFrame({ x: run.x, y: line.baseline + (setting?.rise ?? 0) }, layout.angle),
          grow: setting ? setting.size / own : 1,
          widen: setting?.scale ?? 1,
          ...(format?.colour ? { colour: format.colour } : {}),
          ...(faces[run.at] ? { face: faces[run.at] } : {}),
          ...(fontLooks[run.at] === undefined ? {} : { fontLook: fontLooks[run.at] }),
          ...(turn ? { turn } : {}),
        });
      }
      run = null;
    };
    for (let at = line.start; at < line.end; at += 1) {
      const character = text[at]!;
      const x = line.x[at - line.start]!;
      if (drawsNothing(character) || missing[at]) {
        close();
        continue;
      }
      const joins =
        run !== null &&
        looks[run.at] === looks[at] &&
        faces[run.at] === faces[at] &&
        fontLooks[run.at] === fontLooks[at] &&
        RunFormat.same(formats[run.at], formats[at]) &&
        Math.abs(run.pen - x) <= PEN_SLACK_PT;
      if (!joins) {
        close();
        run = { at, text: '', x, pen: x };
      }
      run!.text += character;
      run!.pen = x + drawn[at]!;
    }
    close();
  }
  return runs;
}

/**
 * Each line's underlines and strikethroughs: a band over each stretch of characters carrying one, in one colour and
 * size, from its first character's left edge to its last visible one's right; spaces inside it underlined too.
 */
function rulesOf(
  chars: Characters,
  layout: BoxLayout,
  glyphs: readonly SetCharacter[],
): DrawnRule[] {
  const { text, looks, formats, settings } = chars;
  const rules: DrawnRule[] = [];
  const band = (
    look: number,
    colour: string | undefined,
    from: number,
    to: number,
    y: number,
    thick: number,
  ) => {
    const corners = [
      { x: from, y: y - thick / 2 },
      { x: to, y: y - thick / 2 },
      { x: to, y: y + thick / 2 },
      { x: from, y: y + thick / 2 },
    ].map((point) => outOfFrame(point, layout.angle)) as [
      PagePoint,
      PagePoint,
      PagePoint,
      PagePoint,
    ];
    rules.push(colour ? { look, corners, colour } : { look, corners });
  };
  for (const line of layout.lines)
    for (const [kind, offset] of [
      ['underline', -PDF_TEXT_UNDERLINE_EM],
      ['strike', PDF_TEXT_STRIKE_EM],
    ] as const) {
      let open: { at: number; last: number } | null = null;
      const close = () => {
        if (!open) return;
        const setting = settings[open.at];
        const size = setting?.size ?? glyphs[open.at]!.size;
        const from = line.x[open.at - line.start]!;
        const to = line.x[open.last - line.start]! + glyphs[open.last]!.advance;
        const y = line.baseline + (setting?.rise ?? 0) + offset * size;
        band(looks[open.at]!, formats[open.at]?.colour, from, to, y, PDF_TEXT_RULE_EM * size);
        open = null;
      };
      for (let at = line.start; at < line.end; at += 1) {
        const format = formats[at];
        const ruled = format?.[kind] === true && !drawsNothing(text[at]);
        if (!ruled) {
          close();
          continue;
        }
        const same =
          open !== null &&
          looks[open.at] === looks[at] &&
          formats[open.at]?.colour === format.colour &&
          settings[open.at]?.size === settings[at]?.size &&
          settings[open.at]?.rise === settings[at]?.rise;
        if (!same) {
          close();
          open = { at, last: at };
        }
        // A space carries the band on only once a character follows it.
        if (!/\s/.test(text[at]!)) open!.last = at;
      }
      close();
    }
  return rules;
}

/**
 * A box's text, its looks and its fragments by object index, as an edit names them; null where one is gone. An added
 * box has no fragments: each of its looks is its own (editing-text.md "Boxes as objects": Add).
 */
function readEdit(file: ReaderFile, edit: TextBoxEdit) {
  if (edit.added) {
    const looks = BoxText.looks(edit.text);
    if (looks.some((look) => look !== ADDED_LOOK)) return null;
    return {
      byAt: new Map<number, TextFragment>(),
      known: [],
      text: BoxText.plain(edit.text),
      looks,
    };
  }
  const read = readTextFragments(file, edit.page);
  if (!read) return null;
  const byAt = new Map(read.fragments.map((fragment) => [fragment.at, fragment]));
  const lines = edit.lines.map((line) => line.map((at) => byAt.get(at)));
  const fragments = lines.flat();
  if (fragments.length === 0 || fragments.some((fragment) => !fragment)) return null;
  const looks = BoxText.looks(edit.text);
  if (looks.some((look) => !byAt.has(look))) return null;
  return { byAt, known: lines as TextFragment[][], text: BoxText.plain(edit.text), looks };
}

/**
 * The fonts of an edit's looks on the loaded `page`: the page's own, and for an added box its own look, no font of the
 * file's, its size and its family as the name its chain is read from.
 */
function editFonts(
  file: ReaderFile,
  page: number,
  edit: TextBoxEdit,
): (look: number) => LookFont | null {
  const fontOf = lookFonts(file, page);
  const { added } = edit;
  if (!added) return fontOf;
  const own: LookFont = {
    font: 0,
    own: added.size,
    scale: 1,
    name: { family: added.font, bold: false, italic: false },
  };
  return (look) => (look === ADDED_LOOK ? own : fontOf(look));
}

/** An added box's shape: upright, its first line's start where it was added, single-spaced, left-aligned. */
const addedShape = ({ at, width, size }: AddedTextBoxLook): TextBoxShape => ({
  angle: 0,
  left: at.x,
  width,
  indent: 0,
  firstBaseline: at.y,
  leading: size * PDF_TEXT_SINGLE_LEADING,
  align: 'left',
  size,
});

/** An added box's middle as it was added: the middle of its first line. */
const addedMiddle = ({ at, width, size }: AddedTextBoxLook): PagePoint => ({
  x: at.x + width / 2,
  y: at.y + ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * size) / 2,
});

/** What the edits ask of the faces: the files to read first, and each face's characters, every box's. */
export type BoxFaceNeeds = {
  readonly wanted: ReadonlySet<string>;
  readonly used: ReadonlyMap<string, ReadonlySet<number>>;
};

/** The faces the edits' characters their own fonts lack are set in, as far as the rack can say yet. */
export function boxFaceNeeds(
  file: ReaderFile,
  edits: readonly TextBoxEdit[],
  rack: BoxFaceRack,
): BoxFaceNeeds {
  const wanted = new Set<string>();
  const used = new Map<string, Set<number>>();
  for (const edit of edits) {
    const read = readEdit(file, edit);
    if (!read) continue;
    file.withPage(edit.page, (page) => {
      const fontOf = editFonts(file, page, edit);
      const answered = answerCharacters(
        file,
        fontOf,
        read.text,
        read.looks,
        rack,
        choicesOf(edit, pageFonts(file, edit.page, page, fontOf)),
      );
      for (const each of answered?.wanted ?? []) wanted.add(each);
      answered?.faces.forEach((face, at) => {
        if (face.kind !== 'face') return;
        const set = used.get(face.file) ?? new Set<number>();
        set.add(read.text.charCodeAt(at));
        used.set(face.file, set);
      });
    });
  }
  return { wanted, used };
}

/**
 * What an edit's characters choose: each run's font, weight and slant, the box's fallback, and its page's own fonts;
 * an added box's every character its run's family or the box's own, as no fragment's font draws it.
 */
const choicesOf = (edit: TextBoxEdit, fonts: readonly PageFont[]): CharacterChoices => ({
  fonts: BoxText.formats(edit.text).map((format) => format?.font ?? edit.added?.font),
  styles: BoxText.formats(edit.text).map(
    (format) => format && { bold: format.bold, italic: format.italic },
  ),
  fallback: edit.format?.fallback,
  pageFonts: edit.added?.facesOnly ? [] : fonts,
});

/** How the characters a box's own fonts lack were answered: each answer's count, and the faces that stand in. */
function answersOf(
  answered: readonly CharacterFace[],
  missing: readonly boolean[],
  looks: readonly number[],
  fontOf: (look: number) => LookFont | null,
  chosen: readonly (string | undefined)[],
): Pick<TextBoxLaidOut, 'answered' | 'substitutes'> {
  const counts: Partial<Record<GlyphAnswer, number>> = {};
  const substitutes = new Map<string, FontSubstitute>();
  answered.forEach((face, at) => {
    if (face.kind === 'own' || face.kind === 'file') return;
    const answer: GlyphAnswer = face.kind === 'face' && !missing[at] ? face.step.answer : 'none';
    // A chosen family drawing its run is no stand-in; a character it lacks names it in the notice.
    if (answer === 'chosen') return;
    counts[answer] = (counts[answer] ?? 0) + 1;
    const font = chosen[at] ?? shownFontName(fontOf(looks[at]!)?.name.family ?? '');
    const family = answer === 'none' ? null : (face as { step: BoxFaceStep }).step.family;
    const lock = face.kind === 'face' ? face.lock : undefined;
    substitutes.set(`${font}:${family}:${lock}`, { font, family, ...(lock ? { lock } : {}) });
  });
  return Object.keys(counts).length > 0
    ? { answered: counts, substitutes: [...substitutes.values()] }
    : {};
}

/**
 * An edit laid out against its page's own fonts, a character they lack in a face of its chain where `supply` holds
 * one, with what drawing it takes out and puts in; null where its page or one of its fragments is no longer there.
 */
export function layTextEdit(
  file: ReaderFile,
  edit: TextBoxEdit,
  supply: BoxFaceSupply | null = null,
): { laidOut: TextBoxLaidOut; held: HeldTextEdit } | null {
  const read = readEdit(file, edit);
  if (!read) return null;
  const { byAt, known, text, looks } = read;
  const { added } = edit;
  const inked = added ? addedShape(added) : TextBoxShape.of(known, known[0]![0]!.angle);
  const formats = BoxText.formats(edit.text);
  const own = (look: number) => (look === ADDED_LOOK ? added!.size : byAt.get(look)!.size);
  const settings = formats.map((format, at) =>
    format ? RunFormat.setting(format, own(looks[at]!)) : undefined,
  );
  const chars: Characters = { text, looks, formats, settings, own };
  return file.withPage(edit.page, (page) => {
    const fontOf = editFonts(file, page, edit);
    const ownFonts = pageFonts(file, edit.page, page, fontOf);
    const choices = choicesOf(edit, ownFonts);
    const answered = answerCharacters(file, fontOf, text, looks, supply?.rack ?? null, choices);
    if (!answered) return null;
    const measured = measure(file, fontOf, text, looks, answered.faces, own, settings, supply);
    // A line's glyphs reach past their ink by their side bearings: the box is as wide as its widest line set as it was.
    const set = known.map((line) => {
      const last = line.at(-1)!;
      const lastLooks = Array.from({ length: last.text.length }, () => last.at);
      const lastAnswered = answerCharacters(file, fontOf, last.text, lastLooks, null);
      const advance = lastAnswered
        ? measure(file, fontOf, last.text, lastLooks, lastAnswered.faces, own).glyphs.reduce(
            (sum, glyph) => sum + glyph.advance,
            0,
          )
        : 0;
      return last.rect[0] + advance - inked.left;
    });
    // editing-text.md "Boxes as objects": the box laid out where its format places it.
    const shape = BoxPlace.shape(
      { ...inked, width: Math.max(inked.width, ...set) },
      added ? addedMiddle(added) : BoxPlace.middleOf(known.flat(), inked.angle),
      edit.format,
    );
    const layout = BoxLayout.lay(text, measured.glyphs, shape, edit.format);
    const missing = measured.missing.filter(Boolean).length;
    // Each look's own size, font and weight and slant, by its fragment's object index; an added box's own look's too.
    const sizes: Record<number, number> = {};
    const fonts: Record<number, string> = {};
    const styles: Record<number, FaceStyle> = {};
    for (const fragment of known.flat()) {
      const name = fontOf(fragment.at)?.name;
      sizes[fragment.at] = fragment.size;
      fonts[fragment.at] = shownFontName(name?.family ?? '');
      styles[fragment.at] = { bold: name?.bold ?? false, italic: name?.italic ?? false };
    }
    if (added) {
      sizes[ADDED_LOOK] = added.size;
      fonts[ADDED_LOOK] = added.font;
      styles[ADDED_LOOK] = { bold: false, italic: false };
    }
    // The box holds Type 3 text where one of its fragments is set in a font the page reads as drawings.
    const drawn = new Set(
      ownFonts.flatMap(({ faces }) =>
        faces.flatMap(({ look, lock }) => (lock === 'drawings' ? [fontOf(look)?.font] : [])),
      ),
    );
    const drawings = known.flat().some((fragment) => drawn.has(fontOf(fragment.at)?.font));
    return {
      laidOut: {
        shape,
        layout,
        missing,
        sizes,
        fonts,
        styles,
        pageFonts: ownFonts.map(({ family, glyphs, faces }) => ({
          family,
          ...(glyphs === null ? {} : { glyphs }),
          // A locked face is no face Bold and Italic may take.
          faces: faces
            .filter(({ lock }) => !lock)
            .map(({ name }) => ({ bold: name.bold, italic: name.italic })),
        })),
        ...answersOf(answered.faces, measured.missing, looks, fontOf, choices.fonts),
        ...(drawings ? { drawings } : {}),
      },
      held: {
        remove: known.flat().map((fragment) => fragment.at),
        runs: runsOf(chars, measured, layout, edit.format?.turn ?? 0),
        rules: rulesOf(chars, layout, measured.glyphs),
        ...(added ? { own: added.size } : {}),
      },
    };
  });
}
