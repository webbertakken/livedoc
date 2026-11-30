import { useId } from 'react';
import { FONT, TEAMMATE, YOU, at } from '@/components/art-tokens';

// The Document scene (docs/specs/019-marketing/marketing-site.md "Feature scenes"): a text document's page as its
// editor draws it (docs/specs/034-text-documents/editing-surface.md), under the ruler, in the office shell
// (hero-text-document-window.tsx). The title is typed, a heading and a paragraph are written with a picture the
// writing wraps round, then a teammate writes the last line of a list. They suggest Thursday for Friday, which waits
// on a card in the margin, and a comment asks a question beside the phrase it is about. Your caret blinks where you
// are writing. Each piece plays at its own --d (hero-mode-animations.css; the caret's blink in
// hero-scenes/document.css). The page is white paper in light and the editor's dark paper in dark.

// The script, in seconds.
const T = {
  page: 0.1,
  title: 0.4,
  subtitle: 1.0,
  heading: 1.5,
  lines: 1.9, // each line 0.3s after the one before
  picture: 2.2,
  list: 3.9,
  teammate: 4.6,
  suggestion: 5.6,
  comment: 6.6,
  you: 7.4,
} as const;

// The page: US Letter at the scene's scale, one-inch margins, centred under the ruler.
const PAGE = { x: 150, y: 22, w: 300, h: 388 } as const;
const LEFT = PAGE.x + 35;
const RIGHT = PAGE.x + PAGE.w - 35;
const LEADING = 14;
// The colour of the third person in the document, who leaves the comment.
const COMMENTER = '#8b5cf6';

const INK = 'fill-[#1f1f1f] dark:fill-[#e3e3e3]';
const MUTED = 'fill-[#5f6368] dark:fill-[#9aa0a6]';
const CARD =
  'fill-white stroke-slate-200 drop-shadow-[0_1px_2px_rgb(15_23_42/0.12)] dark:fill-slate-800 dark:stroke-slate-700';

// The paragraph beside the picture, then the lines under it at the full measure.
const BESIDE = [
  'No release trains and no freeze.',
  'Small changes go out every',
  'week behind a flag, so',
  'deploying is not releasing.',
];
const LIST = ['Tests green on main', 'A rollback rehearsed this month'];
const TEAMMATE_LINE = 'Someone on call until five';

/** A line of the writing, typed out as it is written. */
function Typed({
  x = LEFT,
  y,
  d,
  text,
  size = 9,
  weight,
  className = INK,
}: {
  x?: number;
  y: number;
  d: number;
  text: string;
  size?: number;
  weight?: number;
  className?: string;
}) {
  return (
    <text
      className={`hm-type ${className}`}
      style={at(d, { '--steps': text.length })}
      x={x}
      y={y}
      fontFamily={FONT}
      fontSize={size}
      fontWeight={weight}
    >
      {text}
    </text>
  );
}

/** Someone else's place: a caret in their colour, their name tagged at its top, as the editor marks it. */
function Flag({
  x,
  y,
  colour,
  name,
  d,
}: {
  x: number;
  y: number;
  colour: string;
  name: string;
  d: number;
}) {
  const w = name.length * 4.6 + 6;
  return (
    <g className="hm-pop" style={at(d)}>
      <rect x={x} y={y - 9.5} width="1.2" height="12" fill={colour} />
      <rect x={x + 1.2} y={y - 9.5} width={w} height="8" rx="1.5" fill={colour} />
      <text x={x + 4} y={y - 3.4} fontFamily={FONT} fontSize="6.2" fontWeight="700" fill="#fff">
        {name}
      </text>
    </g>
  );
}

/** The ruler across the page's width, its margins shaded and the indent markers on the left margin. */
function Ruler() {
  return (
    <g>
      <rect
        className="fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-800"
        x={PAGE.x}
        y="2"
        width={PAGE.w}
        height="12"
        strokeWidth="0.6"
      />
      <rect
        className="fill-slate-200/70 dark:fill-slate-800"
        x={PAGE.x}
        y="2"
        width="35"
        height="12"
      />
      <rect
        className="fill-slate-200/70 dark:fill-slate-800"
        x={RIGHT}
        y="2"
        width="35"
        height="12"
      />
      <g className="fill-slate-400 dark:fill-slate-500">
        {Array.from({ length: 24 }, (_, i) => (
          <rect
            key={i}
            x={LEFT + i * 8.75}
            y={i % 4 === 0 ? 6 : 9}
            width="0.6"
            height={i % 4 === 0 ? 5 : 2}
          />
        ))}
      </g>
      <path d={`M${LEFT} 8l-3.6-4h7.2z`} fill={YOU} />
      <path d={`M${RIGHT} 8l-3.6-4h7.2z`} fill={YOU} />
    </g>
  );
}

export function TextDocumentBoard() {
  // Gradient ids unique per window: a landing beat and a feature page can draw this scene on one page.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const sky = `td-sky-${uid}`;
  const picture = { x: RIGHT - 92, y: 124, w: 92, h: 64 };
  const fullY = 212;
  const listY = fullY + 2 * LEADING + 24;
  const teammateY = listY + 2 * LEADING;
  return (
    <>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7dd3fc" />
          <stop offset="1" stopColor="#e0f2fe" />
        </linearGradient>
      </defs>
      <Ruler />

      {/* The page, its soft shadow under it. */}
      <g className="hm-fade" style={at(T.page)}>
        <rect
          x={PAGE.x + 1}
          y={PAGE.y + 2}
          width={PAGE.w}
          height={PAGE.h}
          fill="#0f172a"
          opacity="0.08"
        />
        <rect
          className="fill-white dark:fill-[#1e1f20]"
          x={PAGE.x}
          y={PAGE.y}
          width={PAGE.w}
          height={PAGE.h}
        />
      </g>

      {/* The title in the Title style, and its subtitle. */}
      <Typed y={78} d={T.title} text="How we ship on Fridays" size={20} />
      <Typed
        y={94}
        d={T.subtitle}
        text="A small weekly habit the whole team trusts"
        size={9.5}
        className={MUTED}
      />

      {/* A heading, and a paragraph that wraps round the picture on its right. */}
      <Typed y={116} d={T.heading} text="Why it works" size={13} />
      <g className="hm-wipe" style={at(T.picture)}>
        <rect
          x={picture.x}
          y={picture.y}
          width={picture.w}
          height={picture.h}
          fill={`url(#${sky})`}
        />
        <circle cx={picture.x + 70} cy={picture.y + 16} r="7" fill="#fde68a" />
        <path
          d={`M${picture.x} ${picture.y + picture.h}V${picture.y + 44}q22-20 44-4 14-10 28 0 10-6 20 2v${picture.h - 42}z`}
          fill="#0369a1"
        />
      </g>
      {BESIDE.map((text, i) => (
        <Typed key={text} y={134 + i * LEADING} d={T.lines + i * 0.3} text={text} />
      ))}

      {/* Under the picture, the full measure: the suggestion ("Friday" for "Thursday") and the commented phrase. */}
      <Typed y={fullY} d={T.lines + 1.3} text="We ship on" />
      <g className="hm-fade" style={at(T.suggestion)}>
        <text
          x={LEFT + 48}
          y={fullY}
          fontFamily={FONT}
          fontSize="9"
          fill={TEAMMATE}
          textDecoration="line-through"
        >
          Friday
        </text>
        <text
          x={LEFT + 78}
          y={fullY}
          fontFamily={FONT}
          fontSize="9"
          fill={TEAMMATE}
          textDecoration="underline"
        >
          Thursday
        </text>
      </g>
      <Typed x={LEFT + 120} y={fullY} d={T.lines + 1.6} text="afternoons, and" />
      <rect
        className="hm-fade fill-amber-200 dark:fill-amber-500/40"
        style={at(T.comment)}
        x={LEFT - 1}
        y={fullY + LEADING - 9.5}
        width="86"
        height="13"
      />
      <Typed
        y={fullY + LEADING}
        d={T.lines + 1.9}
        text="roll back in one click if it looks wrong."
      />

      {/* A list: two items written, the third by the teammate as you watch. */}
      <Typed y={fullY + 2 * LEADING + 10} d={T.list - 0.4} text="What we check" size={13} />
      {LIST.map((text, i) => (
        <g key={text}>
          <circle
            className={`hm-pop ${INK}`}
            style={at(T.list + i * 0.3)}
            cx={LEFT + 6}
            cy={listY + i * LEADING - 3}
            r="1.6"
          />
          <Typed x={LEFT + 14} y={listY + i * LEADING} d={T.list + i * 0.3} text={text} />
        </g>
      ))}
      <circle
        className={`hm-pop ${INK}`}
        style={at(T.teammate)}
        cx={LEFT + 6}
        cy={teammateY - 3}
        r="1.6"
      />
      <Typed x={LEFT + 14} y={teammateY} d={T.teammate + 0.2} text={TEAMMATE_LINE} />
      <Flag
        x={LEFT + 14 + TEAMMATE_LINE.length * 4.55}
        y={teammateY}
        colour={TEAMMATE}
        name="Jo"
        d={T.teammate}
      />

      {/* Your own caret, at the end of the paragraph you are writing. */}
      <rect
        className={`hd-caret ${INK}`}
        style={at(T.you)}
        x={LEFT + 117}
        y={134 + 3 * LEADING - 9}
        width="1"
        height="11"
      />

      {/* The suggestion's card in the margin: who, and what it changes. */}
      <g className="hm-pop" style={at(T.suggestion + 0.3)} fontFamily={FONT}>
        <rect
          className={CARD}
          x="462"
          y={fullY - 40}
          width="130"
          height="38"
          rx="6"
          strokeWidth="0.8"
        />
        <circle cx="476" cy={fullY - 26} r="7" fill={TEAMMATE} />
        <text
          x="476"
          y={fullY - 23.4}
          textAnchor="middle"
          fontSize="6.5"
          fontWeight="700"
          fill="#fff"
        >
          JR
        </text>
        <text className={INK} x="488" y={fullY - 24} fontSize="8" fontWeight="700">
          Jo Reyes
        </text>
        <text className={MUTED} x="470" y={fullY - 9} fontSize="7.5">
          Replace: “Friday” with “Thursday”
        </text>
      </g>

      {/* The comment, beside the phrase it is about. */}
      <g className="hm-pop" style={at(T.comment + 0.3)} fontFamily={FONT}>
        <rect
          className={CARD}
          x="462"
          y={fullY + 4}
          width="130"
          height="38"
          rx="6"
          strokeWidth="0.8"
        />
        <circle cx="476" cy={fullY + 18} r="7" fill={COMMENTER} />
        <text
          x="476"
          y={fullY + 20.6}
          textAnchor="middle"
          fontSize="6.5"
          fontWeight="700"
          fill="#fff"
        >
          MC
        </text>
        <text className={INK} x="488" y={fullY + 20} fontSize="8" fontWeight="700">
          Maya Chen
        </text>
        <text className={INK} x="470" y={fullY + 35} fontSize="7.5">
          Can we link the runbook?
        </text>
      </g>
    </>
  );
}
