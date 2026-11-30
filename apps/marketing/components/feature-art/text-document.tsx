// Feature art for the Documents category (docs/specs/019-marketing/marketing-site.md "Story beats",
// docs/specs/034-text-documents/text-document.md): a text document as its editor draws it, small. The office shell's
// title row, menus, toolbar and ruler over a page; two people writing at once; a suggestion waiting for a yes; a
// comment in the margin; a table and a wrapped picture; the files it opens and downloads; and version history. The
// page is white paper in light and dark paper in dark, as the editor draws it (editing-surface.md "The page in the
// dark scheme"). Each is a finished picture at rest; the fa-f-* loops (app/feature-art/modes.css) type a line, blink
// a caret and ring the control in play.

import {
  at,
  Avatar,
  BAR,
  INK,
  MUTED,
  Pill,
  Stage,
  SURFACE,
  TEAMMATE,
  TextLines,
  YOU,
} from './mode-parts';
import { EMERALD, ROSE, SKY } from './shared';

// The page: white paper in light, the editor's dark paper in dark.
const PAPER = 'fill-white stroke-slate-200 dark:fill-[#1e1f20] dark:stroke-slate-800';
// The title row and the toolbar band behind the page, as the office shell draws them.
const SHELL = 'fill-white dark:fill-slate-950';
const BAND = 'fill-slate-100 dark:fill-slate-800';
const GLYPH = 'fill-slate-400 dark:fill-slate-500';
// Share's filled pill.
const SHARE = 'fill-sky-700 dark:fill-sky-400';

/** A page, its top at `y`; `h` may run past the stage's foot, as a page scrolls. */
function Paper({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <rect
      className={PAPER}
      x={x}
      y={y}
      width={w}
      height={h}
      rx="1"
      strokeWidth="0.6"
      fill="#fff"
      stroke="#e2e8f0"
    />
  );
}

/** A line of the writing set as text, in the document's own sans. */
function Words({
  x,
  y,
  text,
  size = 4.6,
  weight,
  className = INK,
}: {
  x: number;
  y: number;
  text: string;
  size?: number;
  weight?: number;
  className?: string;
}) {
  return (
    <text className={className} x={x} y={y} fontSize={size} fontWeight={weight} fill="#1e293b">
      {text}
    </text>
  );
}

/** A coloured caret with its owner's flag above it, as the editor marks someone else's place. */
function Caret({
  x,
  y,
  colour,
  name,
  delay,
}: {
  x: number;
  y: number;
  colour: string;
  name: string;
  delay: number;
}) {
  const w = name.length * 3.6 + 4;
  return (
    <g>
      <rect
        className="fa-f-caret"
        style={at(delay)}
        x={x}
        y={y - 5.2}
        width="0.8"
        height="6.6"
        fill={colour}
      />
      <rect x={x} y={y - 10.6} width={w} height="5.6" rx="1" fill={colour} />
      <text x={x + 2} y={y - 6.6} fontSize="4.2" fontWeight="700" fill="#fff">
        {name}
      </text>
    </g>
  );
}

/** Pages you already know: the title row, the menus, the toolbar and the ruler, over the page you write on. */
export function DocShellArt() {
  return (
    <Stage canvas={false}>
      {/* The title row: back and mark, the name and its format, star; Editing and Share on the right. */}
      <rect className={SHELL} x="0" y="0" width="300" height="25" />
      <rect x="8" y="5" width="8" height="8" rx="2" fill={SKY} />
      <Words x={21} y={10.4} text="Field notes" size={5.6} weight={600} />
      <Pill x={58} y={4.6} text=".DOCX" w={22} />
      <path
        className="stroke-slate-400 dark:stroke-slate-500"
        d="M88 6.4l1.3 2.6 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z"
        fill="none"
        strokeWidth="0.7"
        stroke="#94a3b8"
      />
      <g className={MUTED} fontSize="4.6" fill="#64748b">
        {['File', 'Edit', 'View', 'Insert', 'Format', 'Tools'].map((label, i) => (
          <text key={label} x={21 + [0, 12, 24, 38, 54, 73][i]!} y={20.6}>
            {label}
          </text>
        ))}
      </g>
      <rect
        className="fill-sky-50 stroke-sky-200 dark:fill-sky-500/15 dark:stroke-sky-500/40"
        x="226"
        y="5"
        width="32"
        height="9"
        rx="4.5"
        strokeWidth="0.6"
        fill="#f0f9ff"
        stroke="#bae6fd"
      />
      <text
        className="fill-sky-800 dark:fill-sky-200"
        x="242"
        y="11.2"
        textAnchor="middle"
        fontSize="4.8"
        fontWeight="600"
        fill="#075985"
      >
        Editing
      </text>
      <rect className={SHARE} x="262" y="5" width="30" height="9" rx="4.5" fill="#0369a1" />
      <text
        className="fill-white dark:fill-slate-950"
        x="277"
        y="11.2"
        textAnchor="middle"
        fontSize="4.8"
        fontWeight="600"
        fill="#fff"
      >
        Share
      </text>

      {/* The toolbar, a rounded band across the window: zoom, style, font, size, then B I U and lists. */}
      <rect className={BAND} x="8" y="28" width="284" height="10" rx="5" fill="#f1f5f9" />
      <g className={MUTED} fontSize="4.4" fill="#64748b">
        <text x="16" y="34.6">
          100%
        </text>
        <text x="36" y="34.6">
          Normal text
        </text>
        <text x="66" y="34.6">
          Arial
        </text>
        <text x="86" y="34.6">
          − 11 +
        </text>
      </g>
      <g className={INK} fontSize="5" fill="#1e293b">
        <text className="fa-f-ring" style={at(1.6)} x="110" y="35" fontWeight="800">
          B
        </text>
        <text x="118" y="35" fontStyle="italic">
          I
        </text>
        <text x="125" y="35" textDecoration="underline">
          U
        </text>
      </g>
      <g className={GLYPH} fill="#94a3b8">
        {[140, 150, 160, 176, 186, 196, 212, 222].map((x) => (
          <rect key={x} x={x} y="31" width="6" height="4" rx="1" />
        ))}
      </g>

      {/* The ruler across the page's width, its margins shaded and the indent markers at the left. */}
      <rect
        className="fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-800"
        x="80"
        y="41"
        width="140"
        height="5"
        strokeWidth="0.5"
        fill="#fff"
        stroke="#e2e8f0"
      />
      <rect
        className="fill-slate-100 dark:fill-slate-800"
        x="80"
        y="41"
        width="14"
        height="5"
        fill="#f1f5f9"
      />
      <rect
        className="fill-slate-100 dark:fill-slate-800"
        x="206"
        y="41"
        width="14"
        height="5"
        fill="#f1f5f9"
      />
      <g className={GLYPH} fill="#94a3b8">
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x={96 + i * 9.5} y="43" width="0.5" height="1.6" />
        ))}
      </g>
      <path d="M94 41l-2.2-2h4.4z" fill={SKY} />

      {/* The page, the title set and a line being typed. */}
      <Paper x={80} y={50} w={140} h={60} />
      <Words x={94} y={63} text="How we ship on Fridays" size={8} />
      <Words
        x={94}
        y={71}
        text="A small weekly habit the team trusts"
        size={4.4}
        className={MUTED}
      />
      <TextLines x={94} y={77} w={112} widths={[1, 0.94]} gap={4.4} h={1.8} />
      <g className="fa-f-in" style={at(0.6)}>
        <TextLines x={94} y={85.8} w={112} widths={[0.62]} h={1.8} />
      </g>
      <rect
        className="fa-f-caret"
        style={at(0.9)}
        x="164.5"
        y="84.6"
        width="0.8"
        height="4.4"
        fill={SKY}
      />
    </Stage>
  );
}

/** Write together, live: two people's carets in one page, each line landing as it is typed. */
export function DocTogetherArt() {
  return (
    <Stage canvas={false}>
      <Paper x={70} y={8} w={160} h={100} />
      <Words x={84} y={22} text="Launch notes" size={7.4} />
      <TextLines x={84} y={30} w={132} widths={[1, 0.9]} gap={4.6} h={1.8} />
      <g className="fa-f-in" style={at(0.4)}>
        <TextLines x={84} y={39.2} w={132} widths={[0.56]} h={1.8} />
      </g>
      <Caret x={158.6} y={41.4} colour={YOU} name="You" delay={0.6} />

      <Words x={84} y={55} text="What we learnt" size={5.6} weight={700} />
      <TextLines x={84} y={61} w={132} widths={[1, 0.96, 1]} gap={4.6} h={1.8} />
      <g className="fa-f-in" style={at(1.4)}>
        <TextLines x={84} y={74.8} w={132} widths={[0.4]} h={1.8} />
      </g>
      <Caret x={137.4} y={77} colour={TEAMMATE} name="Jo" delay={1.6} />
      <TextLines x={84} y={86} w={132} widths={[0.9, 1]} gap={4.6} h={1.8} />

      {/* Who is here, at the title row's right. */}
      <Avatar x={248} y={16} initials="TM" colour={YOU} r={5} />
      <Avatar x={258} y={16} initials="JR" colour={TEAMMATE} r={5} />
    </Stage>
  );
}

/** Suggest, then accept: a word struck out and its replacement written in, waiting on a card in the margin. */
export function DocSuggestArt() {
  return (
    <Stage canvas={false}>
      <Paper x={22} y={8} w={150} h={100} />
      <TextLines x={34} y={18} w={126} widths={[1, 0.92]} gap={4.6} h={1.8} />
      {/* The suggestion, in the suggester's colour: "Friday" struck, "Thursday" written in. */}
      <Words x={34} y={34.6} text="We ship on" size={4.8} className={MUTED} />
      <g>
        <text x="60.5" y="34.6" fontSize="4.8" fill={TEAMMATE} textDecoration="line-through">
          Friday
        </text>
        <text
          className="fa-f-in"
          style={at(0.4)}
          x="76"
          y="34.6"
          fontSize="4.8"
          fill={TEAMMATE}
          textDecoration="underline"
        >
          Thursday
        </text>
      </g>
      <Words x={98} y={34.6} text="afternoons." size={4.8} className={MUTED} />
      <TextLines x={34} y={41} w={126} widths={[1, 0.97, 1, 0.84, 1, 0.6]} gap={4.6} h={1.8} />

      {/* The mode, then the suggestion's card: who, what, accept or reject. */}
      <Pill x={190} y={10} text="Suggesting" tone="emerald" w={40} />
      <rect className={SURFACE} x="186" y="24" width="104" height="44" rx="4" strokeWidth="0.6" />
      <Avatar x={197} y={35} initials="JR" colour={TEAMMATE} r={5} />
      <Words x={205} y={33.6} text="Jo Reyes" size={4.8} weight={700} />
      <Words x={205} y={39.6} text="Today, 10:42" size={3.8} className={MUTED} />
      <g className="fa-f-ring" style={at(1.4)}>
        <circle cx="262" cy="35" r="5" fill={EMERALD} fillOpacity="0.16" />
        <path
          d="M259.6 35l1.7 1.7 3.2-3.4"
          fill="none"
          stroke={EMERALD}
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M274 32.6l4.8 4.8M278.8 32.6l-4.8 4.8"
        stroke={ROSE}
        strokeWidth="1"
        strokeLinecap="round"
      />
      <Words x={194} y={52} text="Replace: “Friday”" size={4.4} />
      <Words x={194} y={59} text="with “Thursday”" size={4.4} />
    </Stage>
  );
}

/** Comments beside the writing: a phrase marked, its thread in the margin, a reply arriving. */
export function DocCommentsArt() {
  return (
    <Stage canvas={false}>
      <Paper x={22} y={8} w={150} h={100} />
      <TextLines x={34} y={18} w={126} widths={[1, 0.88]} gap={4.6} h={1.8} />
      {/* The commented phrase, marked as the editor marks it. */}
      <rect
        className="fill-amber-200 dark:fill-amber-500/40"
        x="33"
        y="29.4"
        width="64"
        height="6.6"
        rx="0.8"
        fill="#fde68a"
      />
      <Words x={34} y={34.4} text="Roll back in one click" size={4.8} />
      <TextLines x={100} y={31.6} w={60} widths={[0.9]} h={1.8} />
      <TextLines x={34} y={41} w={126} widths={[1, 0.95, 1, 0.7, 1, 0.9]} gap={4.6} h={1.8} />
      <path
        className="stroke-amber-400"
        d="M172 32.6h14"
        stroke="#fbbf24"
        strokeWidth="0.7"
        strokeDasharray="1.6 1.2"
      />

      <rect className={SURFACE} x="186" y="14" width="104" height="70" rx="4" strokeWidth="0.6" />
      <Avatar x={197} y={25} initials="MC" colour={SKY} r={5} />
      <Words x={205} y={23.6} text="Maya Chen" size={4.8} weight={700} />
      <Words x={205} y={29.6} text="Yesterday" size={3.8} className={MUTED} />
      <Words x={193} y={41} text="Can we link the runbook?" size={4.6} />
      <Pill x={193} y={45} text="Assigned to Jo" tone="violet" w={46} />
      <g className="fa-f-in" style={at(1.0)}>
        <line
          className="stroke-slate-200 dark:stroke-slate-700"
          x1="192"
          x2="284"
          y1="59"
          y2="59"
          strokeWidth="0.6"
          stroke="#e2e8f0"
        />
        <Avatar x={197} y={67} initials="JR" colour={TEAMMATE} r={4.4} />
        <Words x={204.6} y={68.6} text="Added it under Rollback" size={4.4} />
      </g>
    </Stage>
  );
}

/** Tables and pictures: a picture with the writing wrapped round it, and a table under it. */
export function DocTablesArt() {
  return (
    <Stage canvas={false}>
      <Paper x={70} y={6} w={160} h={100} />
      {/* The picture, selected, wrapped by the writing on its right. */}
      <rect x="82" y="14" width="46" height="30" rx="1" fill="#7dd3fc" />
      <circle cx="117" cy="22" r="3.4" fill="#fde68a" />
      <path d="M82 44V36q10-9 20-2 7-5 13 0 7-4 13 1v9z" fill="#0369a1" />
      <rect
        className="fa-f-ring"
        style={at(0.6)}
        x="81"
        y="13"
        width="48"
        height="32"
        fill="none"
        stroke={SKY}
        strokeWidth="0.9"
      />
      <TextLines x={133} y={15} w={85} widths={[1, 0.92, 1, 0.86, 1, 0.7]} gap={4.6} h={1.8} />
      {/* What sits beside the picture: In line, Wrap text (chosen) and Break text. */}
      <g transform="translate(82 47.5)">
        {[0, 1, 2].map((i) => (
          <rect
            key={i}
            className={
              i === 1
                ? 'fill-sky-100 stroke-sky-400 dark:fill-sky-500/25'
                : 'fill-white stroke-slate-200 dark:fill-slate-800 dark:stroke-slate-700'
            }
            x={i * 11}
            y="0"
            width="9.4"
            height="7"
            rx="1.4"
            strokeWidth="0.5"
            fill={i === 1 ? '#e0f2fe' : '#fff'}
            stroke={i === 1 ? '#38bdf8' : '#e2e8f0'}
          />
        ))}
        {[0, 1, 2].map((i) => (
          <rect
            key={`m${i}`}
            className={BAR}
            x={i * 11 + 2.4}
            y="2"
            width="4.6"
            height="3"
            rx="0.4"
            fill="#e2e8f0"
          />
        ))}
      </g>

      {/* The table: a shaded header row and three rows, as Insert > Table makes one. */}
      <g transform="translate(82 60)">
        <rect
          className="fill-slate-100 dark:fill-slate-800"
          x="0"
          y="0"
          width="136"
          height="8"
          fill="#f1f5f9"
        />
        <g
          className="stroke-slate-300 dark:stroke-slate-600"
          stroke="#cbd5e1"
          strokeWidth="0.5"
          fill="none"
        >
          <rect x="0" y="0" width="136" height="32" />
          {[8, 16, 24].map((y) => (
            <line key={y} x1="0" x2="136" y1={y} y2={y} />
          ))}
          {[46, 92].map((x) => (
            <line key={x} x1={x} x2={x} y1="0" y2="32" />
          ))}
        </g>
        <g fontSize="4.2" fontWeight="700">
          {['Step', 'Owner', 'When'].map((label, i) => (
            <text key={label} className={INK} x={3 + i * 46} y="5.6" fill="#1e293b">
              {label}
            </text>
          ))}
        </g>
        {[0, 1, 2].map((row) => (
          <g key={row} className="fa-f-in" style={at(0.8 + row * 0.3)}>
            {[0, 1, 2].map((col) => (
              <rect
                key={col}
                className={BAR}
                x={3 + col * 46}
                y={11 + row * 8}
                width={[30, 22, 18][col]! - row * 2}
                height="1.8"
                rx="0.9"
                fill="#e2e8f0"
              />
            ))}
          </g>
        ))}
      </g>
    </Stage>
  );
}

/** Real Word and OpenDocument files: a .docx and an .odt opened as they are, and the formats it downloads to. */
export function DocFilesArt() {
  const formats = [
    'Microsoft Word (.docx)',
    'OpenDocument format (.odt)',
    'PDF document (.pdf)',
    'EPUB Publication (.epub)',
    'Markdown (.md)',
  ];
  return (
    <Stage canvas={false}>
      {/* The two files, each kept in the format it came in. */}
      {[
        { y: 14, label: 'DOCX', name: 'Brief.docx', tone: '#2563eb' },
        { y: 52, label: 'ODT', name: 'Minutes.odt', tone: '#0d9488' },
      ].map((file) => (
        <g key={file.label}>
          <path
            className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
            d={`M18 ${file.y}h18l7 7v23H18z`}
            strokeWidth="0.7"
            fill="#fff"
            stroke="#cbd5e1"
          />
          <rect x="21" y={file.y + 16} width="19" height="7" rx="1.2" fill={file.tone} />
          <text
            x="30.5"
            y={file.y + 21.4}
            textAnchor="middle"
            fontSize="4.2"
            fontWeight="800"
            fill="#fff"
          >
            {file.label}
          </text>
          <Words x={48} y={file.y + 17} text={file.name} size={4.8} weight={600} />
        </g>
      ))}
      <path
        className="stroke-slate-300 dark:stroke-slate-600"
        d="M92 48h22"
        stroke="#cbd5e1"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path className="fill-slate-300 dark:fill-slate-600" d="M116 48l-4-2.6v5.2z" fill="#cbd5e1" />

      {/* File > Download, its formats listed as the menu lists them; Word in play. */}
      <rect className={SURFACE} x="126" y="8" width="132" height="80" rx="4" strokeWidth="0.6" />
      <Words x={134} y={19} text="Download" size={4.8} weight={700} />
      {formats.map((label, i) => (
        <g key={label}>
          {i === 0 ? (
            <rect
              className="fa-f-ring fill-sky-50 dark:fill-sky-500/15"
              style={at(0.8)}
              x="130"
              y={24 + i * 12}
              width="124"
              height="10"
              rx="2"
              fill="#f0f9ff"
            />
          ) : null}
          <Words x={136} y={31 + i * 12} text={label} size={4.6} />
        </g>
      ))}
    </Stage>
  );
}

/** Every version kept: version history beside the page, a named version among the rest. */
export function DocVersionsArt() {
  const versions = [
    { when: 'Today, 10:42', name: 'Current version', who: 'TM', colour: YOU },
    { when: 'Today, 09:15', name: 'Ready for review', who: 'JR', colour: TEAMMATE },
    { when: 'Yesterday, 16:05', name: '', who: 'MC', colour: SKY },
  ];
  return (
    <Stage canvas={false}>
      <Paper x={22} y={8} w={140} h={100} />
      <Words x={34} y={22} text="Launch plan" size={7} />
      <TextLines x={34} y={29} w={116} widths={[1, 0.9]} gap={4.6} h={1.8} />
      {/* What changed in the version shown, in its author's colour. */}
      <rect
        className="fa-f-in"
        style={at(0.6)}
        x="33"
        y="37.4"
        width="72"
        height="4"
        rx="0.6"
        fill={EMERALD}
        fillOpacity="0.28"
      />
      <TextLines x={34} y={38.6} w={116} widths={[0.6]} h={1.8} />
      <TextLines x={34} y={47} w={116} widths={[1, 0.95, 1, 0.8, 1]} gap={4.6} h={1.8} />

      <rect className={SURFACE} x="176" y="4" width="116" height="88" rx="4" strokeWidth="0.6" />
      <Words x={184} y={15} text="Version history" size={5.2} weight={700} />
      {versions.map((v, i) => (
        <g key={v.when}>
          {i === 1 ? (
            <rect
              className="fa-f-ring fill-sky-50 dark:fill-sky-500/15"
              style={at(1.2)}
              x="180"
              y={20 + i * 22}
              width="108"
              height="20"
              rx="3"
              fill="#f0f9ff"
            />
          ) : null}
          <Words x={186} y={28 + i * 22} text={v.when} size={4.6} weight={600} />
          {v.name ? (
            <Words x={186} y={35 + i * 22} text={v.name} size={4.2} className={MUTED} />
          ) : null}
          <Avatar x={280} y={30 + i * 22} initials={v.who} colour={v.colour} r={3.8} />
        </g>
      ))}
    </Stage>
  );
}
